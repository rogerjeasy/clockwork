import { CLOCKWORK_LABELS } from '@clockwork/shared';
import { route } from '@forge/api';
import { z } from 'zod';
import { IntegrityError, UpstreamUnavailable } from '../../platform/errors';
import type { DrillIncidentFinder } from '../../ports/drillIncidentFinder';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import { DRILL_PROPERTY, drillStampOf, issuePropertiesSchema } from './drillStamp';
import { jsonPost, type JiraRequest } from './request';

// Jira project keys: an uppercase letter, then uppercase letters, digits or underscores.
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,254}$/;
// A lost start is retried within minutes, so its incident is among the project's newest drills.
const NEWEST = 50;

// POST /rest/api/3/search/jql with `properties`: each issue carries the keys asked for.
const pageSchema = z.object({
  issues: z.array(
    z.object({
      id: z.string().regex(/^\d+$/),
      key: z.string(),
      fields: z.object({ summary: z.string() }),
      properties: issuePropertiesSchema,
    }),
  ),
});

/**
 * Finds a drill's incident by the stamp Jira created it with (ADR-39). The
 * search is by label, which Jira indexes for every issue, and the stamp is read
 * from each result, so no entity-property index is needed.
 */
export function createDrillIncidentFinder(deps: {
  /** `api.asApp().requestJira`: the incident is found whoever asks. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}): DrillIncidentFinder {
  return {
    async find(projectKey, drillId) {
      if (!PROJECT_KEY.test(projectKey)) throw new IntegrityError();
      const request = {
        jql: `project = "${projectKey}" AND labels = "${CLOCKWORK_LABELS.drill}" ORDER BY created DESC`,
        fields: ['summary'],
        properties: [DRILL_PROPERTY],
        maxResults: NEWEST,
      };
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/search/jql`, jsonPost(request)),
        deps.http,
      );
      ensureOk(response);
      const page = pageSchema.safeParse(await readJson(response));
      if (!page.success)
        throw new UpstreamUnavailable(undefined, { retryable: false, cause: page.error });
      const found = page.data.issues.find(
        (issue) => drillStampOf(issue.properties).drillId === drillId,
      );
      return found ? { id: found.id, key: found.key, summary: found.fields.summary } : null;
    },
  };
}
