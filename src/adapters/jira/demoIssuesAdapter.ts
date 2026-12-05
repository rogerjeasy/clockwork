import { route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { DemoIssuesPort, ServiceProjectPort } from '../../ports/demoIssues';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';
import { jsonPost, jsonPut, type JiraRequest } from './request';

// The demo's incidents in Jira beyond creating them, and the incident project
// itself (F12). The seed consumer acts as the app (ARCHITECTURE.md §15); the
// project is created as the Jira admin who asks for it.

const searchSchema = z.object({
  issues: z.array(
    z.object({
      id: z.string().min(1),
      key: z.string().min(1),
      fields: z.object({ summary: z.string() }),
    }),
  ),
});
const statusSchema = z.object({
  fields: z.object({ status: z.object({ statusCategory: z.object({ key: z.string() }) }) }),
});
const transitionsSchema = z.object({
  transitions: z.array(
    z.object({
      id: z.string().min(1),
      to: z.object({ statusCategory: z.object({ key: z.string() }) }),
    }),
  ),
});
// Only an app's account counts as not a person; an entry with no author counts as one.
const authorSchema = z.object({ accountType: z.string().optional() }).optional();
const stateSchema = z.object({
  fields: z.object({
    labels: z.array(z.string()).optional(),
    subtasks: z.array(z.unknown()).optional(),
    comment: z
      .object({ comments: z.array(z.object({ author: authorSchema })), total: z.int() })
      .optional(),
  }),
});
const changelogSchema = z.object({
  values: z.array(z.object({ author: authorSchema })),
  isLast: z.boolean().optional(),
});
const propertySchema = z.object({ value: z.object({ proof: z.string().min(1) }) });
const myselfSchema = z.object({ accountId: z.string().min(1) });
const projectSchema = z.object({
  id: z.union([z.int(), z.string()]).transform(String),
  key: z.string().min(1),
});
const projectErrorsSchema = z.object({ errors: z.record(z.string(), z.string()).optional() });

// The IT service management template of a company-managed service project,
// which brings the `[System] Incident` work type (projects API, template table).
const ITSM_TEMPLATE = 'com.atlassian.servicedesk:simplified-it-service-management';
// A workflow from new to done takes at most a few steps (Open, In progress, Resolved).
const MAX_HOPS = 4;

const KEY_TAKEN = (key: string) => `A project already uses the key ${key}. Choose another key.`;
const NAME_TAKEN = 'A project already has this name. Choose another name.';
const NOT_CREATED =
  'Jira did not create the project. Check that Jira Service Management is on this site and try again.';

export interface DemoIssuesAdapterDeps {
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

function parsed<T>(result: z.ZodSafeParseResult<T>): T {
  if (!result.success)
    throw new UpstreamUnavailable(undefined, { retryable: false, cause: result.error });
  return result.data;
}

// The issue property that carries the demo's proof (ADR-38). People can write
// issue properties too, so its value is a proof only Clockwork can compute.
const PROPERTY = 'clockwork.demo';
// A demo incident's history is a handful of entries; a longer one has had people on it.
const HISTORY_PAGE = 100;

const byPerson = (author: z.infer<typeof authorSchema>) => author?.accountType !== 'app';

const refusal = (status: number) =>
  status === 404 ? 'gone' : status === 401 || status === 403 ? 'not_permitted' : null;

const quoted = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`;

export function createDemoIssuesAdapter(deps: DemoIssuesAdapterDeps): DemoIssuesPort {
  let appAccount: string | null = null;

  async function get<T>(path: Parameters<JiraRequest>[0], schema: z.ZodType<T>): Promise<T> {
    const response = await requestWithRetry(() => deps.requestJira(path), deps.http);
    ensureOk(response);
    return parsed(schema.safeParse(await readJson(response)));
  }

  const transition = (issueId: string, body: unknown): Promise<ResponseLike> =>
    requestWithRetry(
      () => deps.requestJira(route`/rest/api/3/issue/${issueId}/transitions`, jsonPost(body)),
      { ...deps.http, idempotent: false },
    );

  async function isDone(issueId: string): Promise<boolean> {
    const issue = await get(route`/rest/api/3/issue/${issueId}?fields=status`, statusSchema);
    return issue.fields.status.statusCategory.key === 'done';
  }

  async function markOf(issueId: string): Promise<string | null> {
    const response = await requestWithRetry(
      () => deps.requestJira(route`/rest/api/3/issue/${issueId}/properties/${PROPERTY}`),
      deps.http,
    );
    if (response.status === 404) return null;
    ensureOk(response);
    // A property someone else shaped is no proof, and no reason to fail.
    const property = propertySchema.safeParse(await readJson(response));
    return property.success ? property.data.value.proof : null;
  }

  /** Takes one transition; a screen that asks for a resolution gets Done. */
  async function take(issueId: string, id: string): Promise<boolean> {
    const plain = await transition(issueId, { transition: { id } });
    if (plain.ok) return true;
    if (plain.status !== 400) ensureOk(plain);
    const resolved = await transition(issueId, {
      transition: { id },
      fields: { resolution: { name: 'Done' } },
    });
    if (resolved.status === 400) return false;
    ensureOk(resolved);
    return true;
  }

  return {
    async findLabelled(projectKey, label) {
      const jql = `project = ${quoted(projectKey)} AND labels = ${quoted(label)} ORDER BY created DESC`;
      const body = { jql, fields: ['summary'], maxResults: 50 };
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/search/jql`, jsonPost(body)),
        deps.http,
      );
      ensureOk(response);
      const page = parsed(searchSchema.safeParse(await readJson(response)));
      return page.issues.map((issue) => ({
        id: issue.id,
        key: issue.key,
        summary: issue.fields.summary,
      }));
    },

    async resolve(issueId) {
      for (let hop = 0; hop < MAX_HOPS; hop += 1) {
        if (await isDone(issueId)) return true;
        const { transitions } = await get(
          route`/rest/api/3/issue/${issueId}/transitions`,
          transitionsSchema,
        );
        const next =
          transitions.find((t) => t.to.statusCategory.key === 'done') ??
          transitions.find((t) => t.to.statusCategory.key === 'indeterminate');
        if (!next || !(await take(issueId, next.id))) return false;
      }
      return isDone(issueId);
    },

    async mark(issueId, proof) {
      const response = await requestWithRetry(
        () =>
          deps.requestJira(
            route`/rest/api/3/issue/${issueId}/properties/${PROPERTY}`,
            jsonPut({ proof }),
          ),
        deps.http,
      );
      ensureOk(response);
    },

    markOf,

    async inspect(issueId) {
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue/${issueId}?fields=labels,subtasks,comment`),
        deps.http,
      );
      const refused = refusal(response.status);
      if (refused) return refused;
      ensureOk(response);
      const { fields } = parsed(stateSchema.safeParse(await readJson(response)));
      const mark = await markOf(issueId);
      const history = await get(
        route`/rest/api/3/issue/${issueId}/changelog?maxResults=${String(HISTORY_PAGE)}`,
        changelogSchema,
      );
      const comments = fields.comment ?? { comments: [], total: 0 };
      const changedByPeople =
        history.isLast === false ||
        history.values.some((entry) => byPerson(entry.author)) ||
        comments.total > comments.comments.length ||
        comments.comments.some((comment) => byPerson(comment.author));
      return {
        labels: fields.labels ?? [],
        mark,
        subtasks: fields.subtasks?.length ?? 0,
        changedByPeople,
      };
    },

    async delete(issueId) {
      // Without deleteSubtasks: Jira refuses an issue that has sub-tasks (400), and so do we.
      const response = await requestWithRetry(
        () =>
          deps.requestJira(route`/rest/api/3/issue/${issueId}`, {
            method: 'DELETE',
            headers: { Accept: 'application/json' },
            body: '',
          }),
        deps.http,
      );
      const refused = refusal(response.status);
      if (refused) return refused;
      if (response.status === 400) return 'refused';
      ensureOk(response);
      return 'deleted';
    },

    async appAccountId() {
      appAccount ??= (await get(route`/rest/api/3/myself`, myselfSchema)).accountId;
      return appAccount;
    },
  };
}

/** Creates the incident project as the Jira admin who asks (POST /rest/api/3/project). */
export function createServiceProjectAdapter(deps: DemoIssuesAdapterDeps): ServiceProjectPort {
  return {
    async createItsmProject(input) {
      const body = {
        key: input.key,
        name: input.name,
        projectTypeKey: 'service_desk',
        projectTemplateKey: ITSM_TEMPLATE,
        leadAccountId: input.leadAccountId,
        assigneeType: 'UNASSIGNED',
      };
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/project`, jsonPost(body)),
        { ...deps.http, idempotent: false },
      );
      if (response.status === 400) {
        // Jira's own words are not shown: they may name other projects.
        const { errors = {} } = parsed(projectErrorsSchema.safeParse(await readJson(response)));
        if ('projectKey' in errors) throw new ValidationError(KEY_TAKEN(input.key));
        if ('projectName' in errors) throw new ValidationError(NAME_TAKEN);
        throw new ValidationError(NOT_CREATED);
      }
      ensureOk(response);
      return parsed(projectSchema.safeParse(await readJson(response)));
    },
  };
}
