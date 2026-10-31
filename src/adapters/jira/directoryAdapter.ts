import { assumeTrustedRoute, route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { DirectoryPort } from '../../ports/directory';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';

// The Roles page's pickers, read as the user, who is a Jira admin there: groups
// from GET /rest/api/3/groups/picker and /group/bulk, project roles from
// GET /rest/api/3/role (manage:jira-configuration).
const groupSchema = z.object({ groupId: z.string().min(1), name: z.string().min(1) });
const pickerSchema = z.object({ groups: z.array(groupSchema) });
const bulkSchema = z.object({ values: z.array(groupSchema) });
const rolesSchema = z.array(
  z.object({
    id: z.int().positive(),
    name: z.string().min(1),
    description: z.string().optional(),
    // Present on a team-managed project's own roles, which no other project shares.
    scope: z.unknown().optional(),
  }),
);
// The role Jira gives installed apps; mapping a Clockwork role to it would mean nothing.
const APP_ROLE = 'atlassian-addons-project-access';
const MAX_GROUPS = '20';
const MAX_NAMES = '50';

export interface JiraDirectoryAdapterDeps {
  /** `api.asUser().requestJira` in production. */
  readonly requestJira: (path: Route) => Promise<ResponseLike>;
  readonly http: RetryOptions;
}

export function createJiraDirectoryAdapter(deps: JiraDirectoryAdapterDeps): DirectoryPort {
  async function read<T>(path: Route, schema: z.ZodType<T>): Promise<T> {
    const response = await requestWithRetry(() => deps.requestJira(path), deps.http);
    ensureOk(response);
    const body = schema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data;
  }

  return {
    async searchGroups(query) {
      const body = await read(
        route`/rest/api/3/groups/picker?query=${query}&maxResults=${MAX_GROUPS}`,
        pickerSchema,
      );
      return body.groups.map(({ groupId, name }) => ({ groupId, name }));
    },

    async projectRoles() {
      const body = await read(route`/rest/api/3/role`, rolesSchema);
      return body
        .filter((role) => role.scope === undefined && role.name !== APP_ROLE)
        .map((role) => ({ roleId: role.id, name: role.name, description: role.description ?? '' }));
    },

    async groupNames(groupIds) {
      if (groupIds.length === 0) return new Map();
      // `route` cannot repeat a parameter, so each id is encoded here instead.
      const ids = groupIds.map((id) => `groupId=${encodeURIComponent(id)}`).join('&');
      const body = await read(
        assumeTrustedRoute(`/rest/api/3/group/bulk?${ids}&maxResults=${MAX_NAMES}`),
        bulkSchema,
      );
      return new Map(body.values.map((group) => [group.groupId, group.name]));
    },
  };
}
