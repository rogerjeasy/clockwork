import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';

// GET /rest/api/3/mypermissions answers for the calling user, so asUser() makes
// the check about that person and Jira's own permission model.
const permission = z.object({ havePermission: z.boolean() });
const bodySchema = z.object({
  permissions: z.object({
    ADMINISTER_PROJECTS: permission,
    ADMINISTER: permission,
    EDIT_ISSUES: permission,
  }),
});

export interface JiraAccessAdapterDeps {
  /** `api.asUser().requestJira` in production. */
  readonly requestJira: (path: Route) => Promise<ResponseLike>;
  readonly http: RetryOptions;
}

/**
 * Clockwork roles for the caller. Until role mapping ships (F1), a project
 * admin holds the deciding roles and everyone else holds none (design D6).
 */
export function createJiraAccessAdapter(deps: JiraAccessAdapterDeps): AccessPort {
  return {
    async forProject({ projectKey }) {
      const response = await requestWithRetry(
        () =>
          deps.requestJira(
            route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER_PROJECTS,ADMINISTER,EDIT_ISSUES`,
          ),
        deps.http,
      );
      ensureOk(response);
      const body = bodySchema.safeParse(await readJson(response));
      if (!body.success)
        throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
      const {
        ADMINISTER_PROJECTS: project,
        ADMINISTER: jira,
        EDIT_ISSUES: edit,
      } = body.data.permissions;
      const base = { jiraAdmin: jira.havePermission, canEditIssues: edit.havePermission };
      return project.havePermission
        ? { roles: ['compliance', 'legal', 'dpo'], source: 'project_admin', ...base }
        : { roles: [], source: 'none', ...base };
    },
  };
}
