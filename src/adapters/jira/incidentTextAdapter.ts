import { route, type Route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { IncidentTextPort } from '../../ports/incidentText';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';
import { adfText } from '../signals/jiraSignals';

// The words on an incident that a fact proposal quotes (ADR-49), flattened
// from ADF the way the awareness review reads them, so a quote is checked
// against the same text people see.

interface Adf {
  readonly type?: string | undefined;
  readonly text?: string | undefined;
  readonly content?: readonly Adf[] | undefined;
}
const adfSchema: z.ZodType<Adf> = z.lazy(() =>
  z.looseObject({
    type: z.string().optional(),
    text: z.string().optional(),
    content: z.array(adfSchema).optional(),
  }),
);
const descriptionSchema = z.object({
  fields: z.object({ description: adfSchema.nullable().optional() }),
});
// Jira limits a comment to a project role or a group with `visibility`.
const commentSchema = z.object({
  body: adfSchema.optional(),
  visibility: z.looseObject({ type: z.string().optional() }).nullable().optional(),
});
// Jira's comment ids are numbers; anything else is never sent on.
const COMMENT_ID = /^\d{1,18}$/;

export interface IncidentTextAdapterDeps {
  /** `api.asUser().requestJira`: the caller reads only what they may browse. */
  readonly requestJira: (path: Route) => Promise<ResponseLike>;
  readonly http: RetryOptions;
}

async function parsed<T>(response: ResponseLike, schema: z.ZodType<T>): Promise<T> {
  ensureOk(response);
  const body = schema.safeParse(await readJson(response));
  if (!body.success) throw new UpstreamUnavailable(undefined, { cause: body.error });
  return body.data;
}

export function createIncidentTextAdapter(deps: IncidentTextAdapterDeps): IncidentTextPort {
  return {
    async description(issueKey) {
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue/${issueKey}?fields=description`),
        deps.http,
      );
      return adfText((await parsed(response, descriptionSchema)).fields.description);
    },

    async comment(issueKey, commentId) {
      if (!COMMENT_ID.test(commentId)) return null;
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`),
        deps.http,
      );
      // Jira answers 404 for a comment that is not there or hidden from the user, 400 for a malformed id.
      if (response.status === 404 || response.status === 400) return null;
      const { body, visibility } = await parsed(response, commentSchema);
      return { text: adfText(body), restricted: visibility !== undefined && visibility !== null };
    },
  };
}
