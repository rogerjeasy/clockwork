import { route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { IncidentCreator, IncidentProject } from '../../ports/incidentCreator';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import { jsonPost, type JiraRequest } from './request';

// The issue types the panel shows on (manifest.yml, displayConditions).
const INCIDENT_TYPES: ReadonlySet<string> = new Set(['Incident', '[System] Incident']);
// Jira's page size for the project search is at most 50; 200 projects is plenty to pick from.
const PAGE_SIZE = 50;
const MAX_PROJECTS = 200;

// GET /rest/api/3/project/search?action=create&expand=issueTypes: the projects
// the caller may create issues in, with their issue types.
const projectPageSchema = z.object({
  values: z.array(
    z.object({
      id: z.string().regex(/^\d+$/),
      key: z.string().min(1),
      name: z.string().min(1),
      issueTypes: z.array(z.object({ id: z.string().regex(/^\d+$/), name: z.string() })).optional(),
    }),
  ),
  isLast: z.boolean().optional(),
});

// POST /rest/api/3/issue answers with the new issue's id and key.
const createdSchema = z.object({ id: z.string().regex(/^\d+$/), key: z.string().min(1) });

export interface IncidentCreatorDeps {
  /** `api.asUser().requestJira`, so Jira's Create issues permission applies. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

/** Plain text as Atlassian Document Format: one paragraph per blank-line-separated block. */
function adf(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: text
      .split(/\n{2,}/)
      .filter((block) => block.trim() !== '')
      .map((block) => ({ type: 'paragraph', content: [{ type: 'text', text: block }] })),
  };
}

export function createIncidentCreator(deps: IncidentCreatorDeps): IncidentCreator {
  async function page(startAt: number) {
    const query = new URLSearchParams({
      action: 'create',
      expand: 'issueTypes',
      startAt: String(startAt),
      maxResults: String(PAGE_SIZE),
    });
    const response = await requestWithRetry(
      () => deps.requestJira(route`/rest/api/3/project/search?${query}`),
      deps.http,
    );
    ensureOk(response);
    const body = projectPageSchema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data;
  }

  return {
    async incidentProjects() {
      const found: IncidentProject[] = [];
      for (let startAt = 0; startAt < MAX_PROJECTS; startAt += PAGE_SIZE) {
        const { values, isLast } = await page(startAt);
        for (const project of values) {
          const type = project.issueTypes?.find((candidate) => INCIDENT_TYPES.has(candidate.name));
          if (type)
            found.push({
              key: project.key,
              id: project.id,
              name: project.name,
              issueTypeId: type.id,
            });
        }
        if (isLast !== false || values.length < PAGE_SIZE) break;
      }
      return found;
    },

    async create(input) {
      const payload = {
        fields: {
          project: { key: input.projectKey },
          issuetype: { id: input.issueTypeId },
          summary: input.summary,
          description: adf(input.description),
          labels: [...input.labels],
        },
        ...(input.properties && { properties: [...input.properties] }),
      };
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue`, jsonPost(payload)),
        // Creating twice would make two incidents: only a rate limit is retried.
        { ...deps.http, idempotent: false },
      );
      ensureOk(response);
      const body = createdSchema.safeParse(await readJson(response));
      if (!body.success)
        throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
      return { key: body.data.key, id: body.data.id };
    },
  };
}
