import { issueKeySchema } from '@clockwork/shared';
import { toUtcInstant } from '@clockwork/shared/time';
import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { JiraPort } from '../../ports/jira';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';

// GET /rest/api/3/issue/{key}: only the fields requested are validated.
const issueBodySchema = z.object({
  key: issueKeySchema,
  fields: z.object({ created: z.string() }),
});

export interface JiraRestAdapterDeps {
  /** `api.asUser().requestJira` in production, so Jira applies the caller's permissions. */
  readonly requestJira: (path: Route) => Promise<ResponseLike>;
  readonly http: RetryOptions;
}

export function createJiraRestAdapter(deps: JiraRestAdapterDeps): JiraPort {
  return {
    async getIssue(issueKey) {
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue/${issueKey}?fields=created`),
        deps.http,
      );
      ensureOk(response);
      const body = issueBodySchema.safeParse(await readJson(response));
      const createdAt = body.success ? toUtcInstant(body.data.fields.created) : null;
      if (!body.success || createdAt === null)
        throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
      return { key: body.data.key, createdAt };
    },
  };
}
