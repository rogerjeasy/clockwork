import { issueKeySchema } from '@clockwork/shared';
import { toUtcInstant } from '@clockwork/shared/time';
import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { JiraPort, JiraUser } from '../../ports/jira';
import { DRILL_PROPERTY, drillStampOf, issuePropertiesSchema } from './drillStamp';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';

// GET /rest/api/3/issue/{key}: only the fields requested are validated.
const issueBodySchema = z.object({
  id: z.string().regex(/^\d+$/),
  key: issueKeySchema,
  fields: z.object({
    summary: z.string(),
    created: z.string(),
    project: z.object({ key: z.string().min(1) }),
    resolutiondate: z.string().nullable().optional(),
    // Only whether one is set matters; its name and members are never read.
    security: z.object({}).nullable().optional(),
    // Only the category: whether the incident sits in a Done status (F11 soft guard).
    status: z.object({ statusCategory: z.object({ key: z.string() }) }).optional(),
    // `clockwork-drill` marks a Drill Mode incident (F10); Jira omits an empty list.
    labels: z.array(z.string()).optional(),
  }),
  properties: issuePropertiesSchema,
});

// GET /rest/api/3/user/bulk returns a page of users. Jira does not document a
// maximum number of accountId parameters, so ids are sent in modest batches.
const usersBodySchema = z.object({
  values: z.array(z.object({ accountId: z.string(), displayName: z.string() })),
});
const USERS_PER_REQUEST = 50;

export interface JiraRestAdapterDeps {
  /** `api.asUser().requestJira` in production, so Jira applies the caller's permissions. */
  readonly requestJira: (path: Route) => Promise<ResponseLike>;
  readonly http: RetryOptions;
}

export function createJiraRestAdapter(deps: JiraRestAdapterDeps): JiraPort {
  return {
    async getIssue(issueKey) {
      const response = await requestWithRetry(
        () =>
          deps.requestJira(
            route`/rest/api/3/issue/${issueKey}?fields=summary,created,project,resolutiondate,security,status,labels&properties=${DRILL_PROPERTY}`,
          ),
        deps.http,
      );
      ensureOk(response);
      const body = issueBodySchema.safeParse(await readJson(response));
      const createdAt = body.success ? toUtcInstant(body.data.fields.created) : null;
      if (!body.success || createdAt === null)
        throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
      const resolved = body.data.fields.resolutiondate;
      return {
        id: body.data.id,
        key: body.data.key,
        summary: body.data.fields.summary,
        projectKey: body.data.fields.project.key,
        createdAt,
        // An unreadable resolution time is treated as still open: duration stays a lower bound.
        resolvedAt: resolved ? toUtcInstant(resolved) : null,
        secured: body.data.fields.security !== null && body.data.fields.security !== undefined,
        ...drillStampOf(body.data.properties),
        ...(body.data.fields.status && {
          done: body.data.fields.status.statusCategory.key === 'done',
        }),
        labels: body.data.fields.labels ?? [],
      };
    },

    async getUsers(accountIds) {
      const unique = [...new Set(accountIds)];
      const users: JiraUser[] = [];
      for (let start = 0; start < unique.length; start += USERS_PER_REQUEST) {
        const batch = unique.slice(start, start + USERS_PER_REQUEST);
        const query = new URLSearchParams([
          ['maxResults', String(USERS_PER_REQUEST)],
          ...batch.map((id): [string, string] => ['accountId', id]),
        ]);
        const response = await requestWithRetry(
          () => deps.requestJira(route`/rest/api/3/user/bulk?${query}`),
          deps.http,
        );
        ensureOk(response);
        const body = usersBodySchema.safeParse(await readJson(response));
        if (!body.success)
          throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
        users.push(
          ...body.data.values.map(({ accountId, displayName }) => ({ accountId, displayName })),
        );
      }
      return users;
    },
  };
}
