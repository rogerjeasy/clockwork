import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { IncidentCreator, IncidentProjectRef } from '../../ports/incidentCreator';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';
import { jsonPost, jsonPut, type JiraRequest } from './request';

// Jira Service Management incident projects and new incidents (F12; Drill
// Mode creates its incidents through the same port). The panel's display
// condition and the tick name the same two work types.
const INCIDENT_TYPES = new Set(['Incident', '[System] Incident']);
const PAGE = 50;
// Twenty pages of service projects is far more than any site holds.
const MAX_PAGES = 20;

const issueTypeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  untranslatedName: z.string().optional(),
  subtask: z.boolean().optional(),
});
const pageSchema = z.object({
  isLast: z.boolean().optional(),
  values: z.array(
    z.object({
      id: z.string().min(1),
      key: z.string().min(1),
      name: z.string().min(1),
      issueTypes: z.array(issueTypeSchema).optional(),
    }),
  ),
});
const createdSchema = z.object({ id: z.string().min(1), key: z.string().min(1) });
const refusalSchema = z.object({
  errorMessages: z.array(z.string()).optional(),
  errors: z.record(z.string(), z.string()).optional(),
});
// What Jira said goes on the Setup page; a step's detail holds at most 500 characters.
const MAX_REASON = 480;

/** Jira's own words for a create it refused: the fields the project requires. */
async function refusal(response: ResponseLike): Promise<ValidationError> {
  const body = refusalSchema.safeParse(await readJson(response).catch(() => null));
  const said = body.success
    ? [...(body.data.errorMessages ?? []), ...Object.values(body.data.errors ?? {})]
    : [];
  const reason = said.join(' ').slice(0, MAX_REASON);
  return new ValidationError(reason === '' ? 'Jira gave no reason.' : reason);
}

export interface IncidentCreatorDeps {
  /** As the user for the Setup page; as the app in the seed consumer. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

/** A plain-text description as Atlassian Document Format: one paragraph per blank-line block. */
export function descriptionAdf(text: string) {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((block) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: block }],
    })),
  };
}

function parsed<T>(result: z.ZodSafeParseResult<T>): T {
  if (!result.success)
    throw new UpstreamUnavailable(undefined, { retryable: false, cause: result.error });
  return result.data;
}

export function createIncidentCreator(deps: IncidentCreatorDeps): IncidentCreator {
  async function page(start: number) {
    const path: Route = route`/rest/api/3/project/search?typeKey=service_desk&expand=issueTypes&startAt=${start}&maxResults=${PAGE}`;
    const response = await requestWithRetry(() => deps.requestJira(path), deps.http);
    ensureOk(response);
    return parsed(pageSchema.safeParse(await readJson(response)));
  }

  // Not retried after a 5xx: the issue may exist; the seed finds it again by its stamp.
  const post = (body: Record<string, unknown>) =>
    requestWithRetry(() => deps.requestJira(route`/rest/api/3/issue`, jsonPost(body)), {
      ...deps.http,
      idempotent: false,
    });

  /**
   * Sets fields past the edit screen where Jira allows it: an app with
   * Administer Jira may override screen security; anyone else edits as the screen allows.
   */
  async function setFields(issueId: string, fields: Record<string, unknown>) {
    const put = (path: Route) =>
      requestWithRetry(() => deps.requestJira(path, jsonPut({ fields })), deps.http);
    const overridden = await put(route`/rest/api/3/issue/${issueId}?overrideScreenSecurity=true`);
    if (overridden.ok) return;
    if (overridden.status !== 403 && overridden.status !== 400) ensureOk(overridden);
    ensureOk(await put(route`/rest/api/3/issue/${issueId}`));
  }

  return {
    async incidentProjects() {
      const found: IncidentProjectRef[] = [];
      for (let n = 0; n < MAX_PAGES; n += 1) {
        const body = await page(n * PAGE);
        for (const project of body.values) {
          const type = project.issueTypes?.find(
            (t) =>
              t.subtask !== true &&
              (INCIDENT_TYPES.has(t.name) || INCIDENT_TYPES.has(t.untranslatedName ?? '')),
          );
          if (type) {
            found.push({
              key: project.key,
              id: project.id,
              name: project.name,
              issueTypeId: type.id,
            });
          }
        }
        if (body.isLast !== false || body.values.length < PAGE) break;
      }
      return found.toSorted((a, b) => a.name.localeCompare(b.name));
    },

    async create(input) {
      const required = {
        project: { key: input.projectKey },
        issuetype: { id: input.issueTypeId },
        summary: input.summary,
      };
      const rest = { description: descriptionAdf(input.description), labels: [...input.labels] };
      // Properties are not screen fields: they go with every try, so no issue exists without them.
      const stamped = input.properties ? { properties: [...input.properties] } : {};
      const full = await post({ fields: { ...required, ...rest }, ...stamped });
      if (full.status !== 400) {
        ensureOk(full);
        return parsed(createdSchema.safeParse(await readJson(full)));
      }
      // Jira refuses fields its create screen lacks (a project may leave Labels
      // off it): create with what the screen must have, then set the rest.
      const minimal = await post({ fields: required, ...stamped });
      // A required field the demo cannot fill: the person must see which one.
      if (minimal.status === 400) throw await refusal(minimal);
      ensureOk(minimal);
      const created = parsed(createdSchema.safeParse(await readJson(minimal)));
      await setFields(created.id, rest);
      return created;
    },
  };
}
