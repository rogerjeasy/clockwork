import { addDaysToDate, toEpochMs, toUtcInstant } from '@clockwork/shared/time';
import { route } from '@forge/api';
import { z } from 'zod';
import { IntegrityError, NotFoundError, UpstreamUnavailable } from '../../platform/errors';
import type { IncidentHistoryPort, IncidentSearchPort, TrackedIncident } from '../../ports/jira';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import { jsonPost, type JiraRequest } from './request';

// The issue types the panel shows on (manifest.yml, displayConditions). JSM
// names its own "[System] Incident"; team-managed projects often add "Incident".
const INCIDENT_TYPES: ReadonlySet<string> = new Set(['Incident', '[System] Incident']);
// Jira's documented maximum page size for the enhanced search.
const PAGE_SIZE = 100;

// GET /rest/api/3/project/{key}: its name and the issue types it uses.
const projectSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  issueTypes: z.array(z.object({ name: z.string() })),
});

// GET /rest/api/3/issuetype: every issue type the caller can see.
const issueTypesSchema = z.array(z.object({ id: z.string().regex(/^\d+$/), name: z.string() }));

// POST /rest/api/3/search/jql: only the fields requested are validated.
const pageSchema = z.object({
  issues: z.array(
    z.object({
      id: z.string().regex(/^\d+$/),
      key: z.string(),
      fields: z.object({
        summary: z.string(),
        created: z.string(),
        project: z.object({ key: z.string().min(1), name: z.string().min(1) }),
        assignee: z.object({ accountId: z.string() }).nullable().optional(),
        labels: z.array(z.string()).optional(),
      }),
    }),
  ),
  nextPageToken: z.string().nullish(),
});

// Jira project keys: an uppercase letter, then uppercase letters, digits or underscores.
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,254}$/;

/** A JQL clause limiting a search to one project, or nothing. Only a project key gets in. */
function inProject(projectKey: string | undefined): string {
  if (projectKey === undefined) return '';
  return `project = "${checkedKey(projectKey)}" AND `;
}

function checkedKey(projectKey: string): string {
  if (!PROJECT_KEY.test(projectKey)) throw new IntegrityError();
  return projectKey;
}

export interface IncidentSearchAdapterDeps {
  /**
   * `api.asApp().requestJira` for the tick, which has no user and must see every
   * incident; `api.asUser()` for pages, so Jira returns only what the caller may open.
   */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

export function createIncidentSearchAdapter(
  deps: IncidentSearchAdapterDeps,
): IncidentSearchPort & IncidentHistoryPort {
  async function read<T>(send: () => ReturnType<JiraRequest>, schema: z.ZodType<T>): Promise<T> {
    const response = await requestWithRetry(send, deps.http);
    ensureOk(response);
    const body = schema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data;
  }

  /** Every issue a JQL query finds, following pages, up to `limit`. */
  async function searchAll(jql: string, limit: number): Promise<TrackedIncident[]> {
    const found: TrackedIncident[] = [];
    let nextPageToken: string | null | undefined;
    do {
      const request = {
        jql,
        fields: ['summary', 'created', 'project', 'assignee', 'labels'],
        maxResults: Math.min(PAGE_SIZE, limit - found.length),
        ...(typeof nextPageToken === 'string' && { nextPageToken }),
      };
      const page = await read(
        () => deps.requestJira(route`/rest/api/3/search/jql`, jsonPost(request)),
        pageSchema,
      );
      for (const issue of page.issues) {
        const createdAt = toUtcInstant(issue.fields.created);
        if (createdAt === null) throw new UpstreamUnavailable(undefined, { retryable: false });
        found.push({
          id: issue.id,
          key: issue.key,
          summary: issue.fields.summary,
          projectKey: issue.fields.project.key,
          projectName: issue.fields.project.name,
          createdAt,
          assignee: issue.fields.assignee?.accountId ?? null,
          ...(issue.fields.labels && { labels: issue.fields.labels }),
        });
      }
      nextPageToken = page.nextPageToken;
    } while (typeof nextPageToken === 'string' && found.length < limit);
    return found.slice(0, limit);
  }

  /** The site's incident issue type ids; a JQL naming a type the site lacks is an error. */
  async function incidentTypeIds(): Promise<string[]> {
    const types = await read(
      () => deps.requestJira(route`/rest/api/3/issuetype`),
      issueTypesSchema,
    );
    return types.filter((type) => INCIDENT_TYPES.has(type.name)).map((type) => type.id);
  }

  return {
    async recentIncidents(createdSince, limit, projectKey) {
      const scope = inProject(projectKey);
      const ids = await incidentTypeIds();
      if (ids.length === 0) return [];
      // A date, not an instant: JQL reads times in the app user's zone, and a
      // 90-day window does not need the hours.
      return searchAll(
        `${scope}issuetype in (${ids.join(', ')}) AND created >= "${createdSince.slice(0, 10)}" ORDER BY created DESC`,
        limit,
      );
    },

    async createdBetween(start, end, limit) {
      const ids = await incidentTypeIds();
      if (ids.length === 0) return { incidents: [], capped: false };
      // JQL reads dates in the caller's own Jira zone, so search a day wider on
      // each side and keep the exact instants here.
      const from = addDaysToDate(start.slice(0, 10), -1);
      const to = addDaysToDate(end.slice(0, 10), 2);
      const found = await searchAll(
        `issuetype in (${ids.join(', ')}) AND created >= "${from}" AND created < "${to}" ORDER BY created DESC`,
        limit,
      );
      return {
        incidents: found.filter(
          (incident) =>
            toEpochMs(incident.createdAt) >= toEpochMs(start) &&
            toEpochMs(incident.createdAt) < toEpochMs(end),
        ),
        capped: found.length >= limit,
      };
    },

    async project(projectKey) {
      const key = checkedKey(projectKey);
      try {
        const found = await read(
          () => deps.requestJira(route`/rest/api/3/project/${key}`),
          projectSchema,
        );
        return {
          key: found.key,
          name: found.name,
          hasIncidentTypes: found.issueTypes.some((type) => INCIDENT_TYPES.has(type.name)),
        };
      } catch (error) {
        // Jira answers 404 for a project the caller cannot browse, as for one that does not exist.
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    async incidentsByIds(issueIds, projectKey) {
      const scope = inProject(projectKey);
      // The ids come from Clockwork's own store; still, only digits reach JQL.
      if (!issueIds.every((id) => /^\d+$/.test(id))) throw new IntegrityError();
      const found: TrackedIncident[] = [];
      for (let start = 0; start < issueIds.length; start += PAGE_SIZE) {
        const batch = issueIds.slice(start, start + PAGE_SIZE);
        found.push(...(await searchAll(`${scope}id in (${batch.join(', ')})`, batch.length)));
      }
      return found;
    },
  };
}
