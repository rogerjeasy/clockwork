import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { NotFoundError, PermissionError, UpstreamUnavailable } from '../../platform/errors';
import type {
  ConfluencePort,
  ConfluenceReach,
  RecordPageRef,
  RecordSpace,
} from '../../ports/confluence';
import { attachmentBody } from './multipart';
import { recordPageAdf } from './recordPage';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';

// Confluence REST as the app (F7.3). Spaces and pages use the v2 API; a space
// is restricted through v2 role assignments, because the v1 space-permission
// endpoints refuse apps. Attachments have no v2 upload, so they use v1 with a
// multipart body built by hand: Forge's requestConfluence takes a string or an
// ArrayBuffer, not FormData.

/** `api.asApp().requestConfluence`. */
export type ConfluenceRequest = (
  path: Route,
  init?: {
    readonly method: string;
    readonly headers: Record<string, string>;
    readonly body?: string | ArrayBuffer;
  },
) => Promise<ResponseLike>;

export interface ConfluenceAdapterDeps {
  readonly requestConfluence: ConfluenceRequest;
  readonly http: RetryOptions;
  /** The multipart boundary; random in production. */
  readonly boundary: () => string;
}

const links = z.object({ webui: z.string().optional(), base: z.string().optional() }).optional();
const spaceSchema = z.object({ id: z.coerce.string(), key: z.string(), _links: links });
const listOf = <T extends z.ZodType>(item: T) =>
  z.object({ results: z.array(item), _links: links });
const pageSchema = z.object({
  id: z.coerce.string(),
  version: z.object({ number: z.int().positive() }),
  _links: links,
});
const modeSchema = z.object({ mode: z.string() });
const userSchema = z.object({ accountId: z.string().min(1) });
const rolesSchema = listOf(z.object({ id: z.coerce.string(), name: z.string() }));

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new UpstreamUnavailable(undefined, { retryable: false, cause: result.error });
  }
  return result.data;
}

/** An address from Confluence's `_links`, or null when it gave none. */
function urlOf(own: z.infer<typeof links>, base: string | undefined): string | null {
  const root = own?.base ?? base;
  return own?.webui && root ? `${root}${own.webui}` : null;
}

export function createConfluenceAdapter(deps: ConfluenceAdapterDeps): ConfluencePort {
  const send = async (path: Route, init?: Parameters<ConfluenceRequest>[1], idempotent = true) => {
    const response = await requestWithRetry(() => deps.requestConfluence(path, init), {
      ...deps.http,
      idempotent,
    });
    if (!response.ok) {
      // Which call Confluence refused, never what it said: its message may quote content.
      deps.http.logger.warn('confluence.refused', {
        component: 'confluence',
        operation: `${init?.method ?? 'GET'} ${path.value.split('?')[0] ?? ''}`,
        status: response.status,
      });
    }
    ensureOk(response);
    return readJson(response);
  };
  const get = <T>(path: Route, schema: z.ZodType<T>) => send(path).then((b) => parsed(schema, b));
  const write = <T>(method: string, path: Route, body: unknown, schema: z.ZodType<T>) =>
    send(
      path,
      { method, headers: JSON_HEADERS, body: JSON.stringify(body) },
      method === 'PUT',
    ).then((b) => parsed(schema, b));

  /** The ids of the site's built-in Admin and Viewer space roles. */
  async function roleIds() {
    const { results } = await get(route`/wiki/api/v2/space-roles`, rolesSchema);
    const named = (name: string) => results.find((r) => r.name.toLowerCase() === name)?.id;
    const admin = named('admin');
    const viewer = named('viewer');
    if (!admin || !viewer) throw new UpstreamUnavailable(undefined, { retryable: false });
    return { admin, viewer };
  }

  const toPage = (page: z.infer<typeof pageSchema>, base?: string): RecordPageRef => ({
    id: page.id,
    version: page.version.number,
    url: urlOf(page._links, base),
  });
  const toSpace = (space: z.infer<typeof spaceSchema>, base?: string): RecordSpace => ({
    id: space.id,
    key: space.key,
    url: urlOf(space._links, base),
  });

  return {
    async reach(): Promise<ConfluenceReach> {
      try {
        const { mode } = await get(route`/wiki/api/v2/space-role-mode`, modeSchema);
        const { accountId } = await get(route`/wiki/rest/api/user/current`, userSchema);
        return {
          status: 'available',
          mode: mode === 'PRE_ROLES' ? 'legacy' : 'roles',
          appAccountId: accountId,
        };
      } catch (error) {
        // 401, 403 and 404 are how a site answers an app it has not connected,
        // or a site without Confluence; anything else is an outage.
        if (error instanceof PermissionError || error instanceof NotFoundError) {
          return { status: 'unavailable' };
        }
        throw error;
      }
    },

    async findSpace(key) {
      const { results, _links } = await get(
        route`/wiki/api/v2/spaces?keys=${key}`,
        listOf(spaceSchema),
      );
      const [space] = results;
      return space ? toSpace(space, _links?.base) : null;
    },

    async createSpace(space, reach) {
      if (reach.mode === 'legacy') {
        // Visible only to its creator, the app; the admin page says so (F7 C1).
        const created = await write(
          'POST',
          route`/wiki/rest/api/space/_private`,
          {
            key: space.key,
            name: space.name,
            description: { plain: { value: space.description, representation: 'plain' } },
          },
          spaceSchema,
        );
        return toSpace(created);
      }
      const roles = await roleIds();
      const created = await write(
        'POST',
        route`/wiki/api/v2/spaces`,
        {
          key: space.key,
          name: space.name,
          description: { value: space.description, representation: 'plain' },
          // Passing role assignments replaces the default access for every licensed user.
          roleAssignments: [
            {
              principal: { principalType: 'USER', principalId: reach.appAccountId },
              roleId: roles.admin,
            },
            ...space.readerGroupIds.map((groupId) => ({
              principal: { principalType: 'GROUP', principalId: groupId },
              roleId: roles.viewer,
            })),
          ],
        },
        spaceSchema,
      );
      return toSpace(created);
    },

    async addAdmin(space, accountId) {
      const roles = await roleIds();
      await send(
        route`/wiki/api/v2/spaces/${space.id}/role-assignments`,
        {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify([
            { principal: { principalType: 'USER', principalId: accountId }, roleId: roles.admin },
          ]),
        },
        // Assigning the same role twice ends the same way.
        true,
      );
    },

    async updateReaders(space, change) {
      if (change.add.length === 0 && change.remove.length === 0) return;
      const roles = await roleIds();
      const group = (principalId: string) => ({ principalType: 'GROUP', principalId });
      await send(
        route`/wiki/api/v2/spaces/${space.id}/role-assignments`,
        {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify([
            ...change.add.map((id) => ({ principal: group(id), roleId: roles.viewer })),
            // Without a role id, the principal loses its role in the space.
            ...change.remove.map((id) => ({ principal: group(id) })),
          ]),
        },
        // Setting the same assignments twice ends the same way.
        true,
      );
    },

    async findPage(spaceId, title) {
      const { results, _links } = await get(
        route`/wiki/api/v2/spaces/${spaceId}/pages?title=${title}&status=current`,
        listOf(pageSchema),
      );
      const [page] = results;
      return page ? toPage(page, _links?.base) : null;
    },

    async createPage(spaceId, title, report) {
      const page = await write(
        'POST',
        route`/wiki/api/v2/pages`,
        {
          spaceId,
          status: 'current',
          title,
          body: {
            representation: 'atlas_doc_format',
            value: JSON.stringify(recordPageAdf(report)),
          },
        },
        pageSchema,
      );
      return toPage(page);
    },

    async updatePage(page, title, report, message) {
      const updated = await write(
        'PUT',
        route`/wiki/api/v2/pages/${page.id}`,
        {
          id: page.id,
          status: 'current',
          title,
          body: {
            representation: 'atlas_doc_format',
            value: JSON.stringify(recordPageAdf(report)),
          },
          version: { number: page.version + 1, message },
        },
        pageSchema,
      );
      return { ...toPage(updated), url: page.url };
    },

    async removePage(pageId) {
      const response = await requestWithRetry(
        () =>
          deps.requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
            method: 'DELETE',
            headers: {},
          }),
        // Deleting twice ends the same way: the page is in the trash, or gone.
        { ...deps.http, idempotent: true },
      );
      if (response.status === 404) return;
      ensureOk(response);
    },

    async attach(pageId, file) {
      const boundary = deps.boundary();
      await send(
        route`/wiki/rest/api/content/${pageId}/child/attachment?status=current`,
        {
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
            // Confluence refuses uploads without it (XSRF check).
            'X-Atlassian-Token': 'nocheck',
          },
          body: attachmentBody(boundary, file),
        },
        // A failed upload may have landed: never send it twice.
        false,
      );
    },
  };
}
