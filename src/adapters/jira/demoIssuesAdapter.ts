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
import { jsonPost, type JiraRequest } from './request';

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
const labelsSchema = z.object({ fields: z.object({ labels: z.array(z.string()).optional() }) });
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

    async remove(issueId, label) {
      const current = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue/${issueId}?fields=labels`),
        deps.http,
      );
      if (current.status === 404) return 'gone';
      if (current.status === 403 || current.status === 401) return 'not_permitted';
      ensureOk(current);
      const { fields } = parsed(labelsSchema.safeParse(await readJson(current)));
      if (!(fields.labels ?? []).includes(label)) return 'unlabelled';
      const deleted = await requestWithRetry(
        () =>
          deps.requestJira(route`/rest/api/3/issue/${issueId}?deleteSubtasks=true`, {
            method: 'DELETE',
            headers: { Accept: 'application/json' },
            body: '',
          }),
        deps.http,
      );
      if (deleted.status === 404) return 'gone';
      if (deleted.status === 403 || deleted.status === 401) return 'not_permitted';
      ensureOk(deleted);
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
