import { route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { ViewerPort } from '../../ports/viewer';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import type { JiraRequest } from './request';

// GET /rest/api/3/myself (read:jira-user): the caller's profile; only the time
// zone is read. Jira omits it where the user keeps the site's default.
const myselfSchema = z.object({ timeZone: z.string().min(1).optional() });
// GET /rest/api/3/serverInfo (any scope): the site's address.
const serverInfoSchema = z.object({ baseUrl: z.url() });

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
      return (await read(route`/rest/api/3/myself`, myselfSchema)).timeZone ?? null;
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
