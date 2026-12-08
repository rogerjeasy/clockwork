import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { Organization, OrganizationsPort, ServiceDeskPort } from '../../ports/organizations';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';
import { jsonPost, jsonPut, type JiraRequest } from './request';

// The Organizations field's id differs per site (customfield_10002 on the dev
// site), so it is found by its type in GET /rest/api/3/field. The value's shape
// is not documented: ids arrived as strings on the dev site (recorded 30 Oct
// 2026); numbers are accepted too, as Jira takes them when the field is set.
const ORGANIZATIONS_TYPE = 'com.atlassian.servicedesk:sd-customer-organizations';

const fieldsSchema = z.array(
  z.object({ id: z.string(), schema: z.object({ custom: z.string().optional() }).optional() }),
);
const organizationSchema = z.object({
  id: z.union([z.int(), z.string().regex(/^\d+$/)]).transform(String),
  name: z.string().min(1),
});
const issueSchema = z.object({ fields: z.record(z.string(), z.unknown()) });
const valueSchema = z.array(organizationSchema).nullable().optional();
const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ isLastPage: z.boolean(), values: z.array(item) });
const deskSchema = z.object({ id: z.string(), projectKey: z.string() });
const searchSchema = z.object({ issues: z.array(z.object({ id: z.string().min(1) })) });

// Service desk API pages hold 50 by default. Twenty pages cover any demo site;
// past that a name may be missed and an organisation created twice.
const PAGE = 50;
const MAX_PAGES = 20;

export interface OrganizationsAdapterDeps {
  /** `api.asUser().requestJira` in production. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
  /** Monotonic milliseconds, for the field-id cache. */
  readonly now: () => number;
  readonly fieldTtlMs: number;
}

async function getJson(deps: OrganizationsAdapterDeps, path: Route): Promise<unknown> {
  const response = await requestWithRetry(() => deps.requestJira(path), deps.http);
  ensureOk(response);
  return readJson(response);
}

function parsed<T>(result: z.ZodSafeParseResult<T>): T {
  if (!result.success)
    throw new UpstreamUnavailable(undefined, { retryable: false, cause: result.error });
  return result.data;
}

async function send(
  deps: OrganizationsAdapterDeps,
  path: Route,
  init: ReturnType<typeof jsonPost>,
): Promise<ResponseLike> {
  // Not retried after a 5xx: a create may have landed, and the seed is re-run safely.
  const response = await requestWithRetry(() => deps.requestJira(path, init), {
    ...deps.http,
    idempotent: false,
  });
  ensureOk(response);
  return response;
}

async function allPages<T extends z.ZodType>(
  deps: OrganizationsAdapterDeps,
  path: (start: number) => Route,
  item: T,
): Promise<z.output<T>[]> {
  const items: z.output<T>[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = parsed(pageSchema(item).safeParse(await getJson(deps, path(page * PAGE))));
    items.push(...body.values);
    if (body.isLastPage) break;
  }
  return items;
}

/**
 * JSM organisations: the incident's Organizations field (every plan), and,
 * for the demo seed, creating organisations and adding them to a service desk.
 */
export function createOrganizationsAdapter(
  deps: OrganizationsAdapterDeps,
): OrganizationsPort & ServiceDeskPort {
  // Fields are site configuration and rarely change; one lookup per instance per TTL.
  let cached: { readonly fieldId: string | null; readonly at: number } | null = null;

  async function fieldId(): Promise<string | null> {
    if (cached && deps.now() - cached.at < deps.fieldTtlMs) return cached.fieldId;
    const fields = parsed(fieldsSchema.safeParse(await getJson(deps, route`/rest/api/3/field`)));
    const field = fields.find((f) => f.schema?.custom === ORGANIZATIONS_TYPE);
    cached = { fieldId: field?.id ?? null, at: deps.now() };
    return cached.fieldId;
  }

  async function onIssue(issueKey: string): Promise<readonly Organization[]> {
    const id = await fieldId();
    if (id === null) return [];
    const issue = parsed(
      issueSchema.safeParse(await getJson(deps, route`/rest/api/3/issue/${issueKey}?fields=${id}`)),
    );
    return parsed(valueSchema.safeParse(issue.fields[id])) ?? [];
  }

  const organizations = () =>
    allPages(
      deps,
      (start) => route`/rest/servicedeskapi/organization?start=${start}&limit=${PAGE}`,
      organizationSchema,
    );

  return {
    onIssue,

    async all() {
      const found = await organizations();
      return found.toSorted((a, b) => a.name.localeCompare(b.name));
    },

    async ensureOrganizations(names) {
      const existing = await organizations();
      const ids = new Map(existing.map((org) => [org.name, org.id]));
      for (const name of names) {
        if (ids.has(name)) continue;
        const created = await send(
          deps,
          route`/rest/servicedeskapi/organization`,
          jsonPost({ name }),
        );
        ids.set(name, parsed(organizationSchema.safeParse(await readJson(created))).id);
      }
      return new Map(
        names.flatMap((name) => {
          const id = ids.get(name);
          return id === undefined ? [] : [[name, id] as const];
        }),
      );
    },

    async serviceDeskOf(projectKey) {
      const desks = await allPages(
        deps,
        (start) => route`/rest/servicedeskapi/servicedesk?start=${start}&limit=${PAGE}`,
        deskSchema,
      );
      return desks.find((candidate) => candidate.projectKey === projectKey)?.id ?? null;
    },

    async addToServiceDesk(serviceDeskId, orgIds) {
      // One by one: the API takes a single organisation, and answers 204 if it is already there.
      for (const orgId of orgIds) {
        await send(
          deps,
          route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/organization`,
          jsonPost({ organizationId: Number(orgId) }),
        );
      }
    },

    async usage(orgId, serviceDeskId) {
      const found = await requestWithRetry(
        () => deps.requestJira(route`/rest/servicedeskapi/organization/${orgId}`),
        deps.http,
      );
      if (found.status === 404) return 'gone';
      ensureOk(found);
      const { name } = parsed(organizationSchema.safeParse(await readJson(found)));
      const users = parsed(
        pageSchema(z.unknown()).safeParse(
          await getJson(
            deps,
            route`/rest/servicedeskapi/organization/${orgId}/user?start=0&limit=1`,
          ),
        ),
      );
      const desks = await allPages(
        deps,
        (start) => route`/rest/servicedeskapi/servicedesk?start=${start}&limit=${PAGE}`,
        deskSchema,
      );
      let otherDesks = false;
      for (const desk of desks.filter((d) => d.id !== serviceDeskId)) {
        const linked = await allPages(
          deps,
          (start) =>
            route`/rest/servicedeskapi/servicedesk/${desk.id}/organization?start=${start}&limit=${PAGE}`,
          organizationSchema,
        );
        otherDesks = linked.some((org) => org.id === orgId);
        if (otherDesks) break;
      }
      // JQL names an organisation by its name (JSM "organizations" field).
      const jql = `organizations = "${name.replace(/["\\]/g, '\\$&')}"`;
      const response = await requestWithRetry(
        () =>
          deps.requestJira(
            route`/rest/api/3/search/jql`,
            jsonPost({ jql, fields: ['created'], maxResults: PAGE }),
          ),
        deps.http,
      );
      ensureOk(response);
      const { issues } = parsed(searchSchema.safeParse(await readJson(response)));
      return { members: users.values.length > 0, otherDesks, requestIds: issues.map((i) => i.id) };
    },

    async deleteOrganization(orgId) {
      // DELETE /rest/servicedeskapi/organization/{id}: Jira admins only; it goes with every link it had.
      // It answers 415 unless the request says JSON, though it carries no body (probed 6 Dec 2026).
      const path = route`/rest/servicedeskapi/organization/${orgId}`;
      const response = await requestWithRetry(
        () =>
          deps.requestJira(path, {
            method: 'DELETE',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          }),
        deps.http,
      );
      if (response.status === 404) return 'gone';
      ensureOk(response);
      return 'deleted';
    },

    async addToIssue(issueKey, orgIds) {
      const id = await fieldId();
      if (id === null) return 'no_field';
      const current = (await onIssue(issueKey)).map((org) => org.id);
      const all = [...new Set([...current, ...orgIds])].map(Number);
      await send(deps, route`/rest/api/3/issue/${issueKey}`, jsonPut({ fields: { [id]: all } }));
      return 'set';
    },
  };
}
