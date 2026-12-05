import { toUtcInstant } from '@clockwork/shared/time';
import { route } from '@forge/api';
import { z } from 'zod';
import { IntegrityError, UpstreamUnavailable } from '../../platform/errors';
import type { WorkflowJiraPort } from '../../ports/workflow';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import type { JiraRequest } from './request';

// GET /rest/api/3/status/{idOrName}: only the category is read.
const statusSchema = z.object({ statusCategory: z.object({ key: z.string().min(1) }) });

// GET /rest/api/3/issue/{id}?fields=created,labels
const issueSchema = z.object({
  id: z.string().regex(/^\d+$/),
  key: z.string().min(1),
  fields: z.object({ created: z.string(), labels: z.array(z.string()).optional() }),
});

const NUMERIC = /^\d+$/;

export interface WorkflowAdapterDeps {
  /** `api.asApp().requestJira`: the validator has no user to act as (ARCHITECTURE.md §15). */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

/** Jira as the workflow guard reads it (F11). */
export function createWorkflowAdapter(deps: WorkflowAdapterDeps): WorkflowJiraPort {
  async function read<T>(send: () => ReturnType<JiraRequest>, schema: z.ZodType<T>): Promise<T> {
    const response = await requestWithRetry(send, deps.http);
    ensureOk(response);
    const body = schema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data;
  }

  return {
    async statusCategory(statusId) {
      // Status and issue ids come from Jira's own payload; still, only digits reach a path.
      if (!NUMERIC.test(statusId)) throw new IntegrityError();
      const status = await read(
        () => deps.requestJira(route`/rest/api/3/status/${statusId}`),
        statusSchema,
      );
      return status.statusCategory.key;
    },

    async issue(issueId) {
      if (!NUMERIC.test(issueId)) throw new IntegrityError();
      const issue = await read(
        () => deps.requestJira(route`/rest/api/3/issue/${issueId}?fields=created,labels`),
        issueSchema,
      );
      const createdAt = toUtcInstant(issue.fields.created);
      if (createdAt === null) throw new UpstreamUnavailable(undefined, { retryable: false });
      return { id: issue.id, key: issue.key, createdAt, labels: issue.fields.labels ?? [] };
    },
  };
}
