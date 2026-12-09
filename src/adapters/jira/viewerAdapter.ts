import { route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { ViewerPort } from '../../ports/viewer';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import type { JiraRequest } from './request';

// GET /rest/api/3/myself (read:jira-user): the caller's profile; only the time
// zone is read. Jira omits it where the user keeps the site's default.
const myselfSchema = z.object({ timeZone: z.string().min(1).optional() });
// GET /rest/api/3/serverInfo (any scope, anonymous): the site's address, and
// `serverTimeZone`, the site's default zone, which Jira itself shows a user
// who keeps it. The other source, application property
// `jira.default.timezone`, needs Administer Jira and a configuration scope.
const serverInfoSchema = z.object({ baseUrl: z.url() });
const siteZoneSchema = z.object({ serverTimeZone: z.string().min(1).optional() });
// GET /rest/api/3/mypermissions (read:jira-work), asked of one issue: issue
// security and the project's permission scheme both apply.
const commentSchema = z.object({
  permissions: z.object({ ADD_COMMENTS: z.object({ havePermission: z.boolean() }) }),
});

export interface ViewerAdapterDeps {
  /** `api.asUser().requestJira`: the caller's own profile. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

export function createViewerAdapter(deps: ViewerAdapterDeps): ViewerPort {
  async function read<T>(path: ReturnType<typeof route>, schema: z.ZodType<T>): Promise<T> {
    const response = await requestWithRetry(() => deps.requestJira(path), deps.http);
    ensureOk(response);
    const body = schema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data;
  }

  return {
    async timeZone() {
      const own = (await read(route`/rest/api/3/myself`, myselfSchema)).timeZone;
      if (own !== undefined) return own;
      return (await read(route`/rest/api/3/serverInfo`, siteZoneSchema)).serverTimeZone ?? null;
    },
    async canComment(issueKey) {
      const body = await read(
        route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=ADD_COMMENTS`,
        commentSchema,
      );
      return body.permissions.ADD_COMMENTS.havePermission;
    },
    async siteUrl() {
      // Links are built as `${siteUrl}/browse/KEY`, so a trailing slash is dropped.
      return (await read(route`/rest/api/3/serverInfo`, serverInfoSchema)).baseUrl.replace(
        /\/+$/,
        '',
      );
    },
  };
}
