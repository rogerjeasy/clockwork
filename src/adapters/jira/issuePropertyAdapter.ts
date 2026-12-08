import { route } from '@forge/api';
import { canonicalJson } from '../../domain/evidence/chain';
import { STATE_PROPERTY } from '../../domain/obligations/jql';
import type { IssuePropertyWriter } from '../../ports/issueProperty';
import { ensureOk, requestWithRetry, type RetryOptions } from '../http';
import { jsonPut, type JiraRequest } from './request';

export interface IssuePropertyAdapterDeps {
  /**
   * `api.asApp().requestJira`: Clockwork writes its own derived state, which a
   * person may lack the Edit issues permission to write (ARCHITECTURE.md §15).
   */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

/**
 * The `clockwork.state` property among an issue's `properties`, in canonical
 * JSON, or `{}` where Jira holds none. Unvalidated on purpose: anyone who may
 * edit the issue can write it, and the tick only compares it with what
 * Clockwork would write, rewriting whatever differs (ADR-46).
 */
export function jqlStateOf(properties: Record<string, unknown> | undefined): {
  jqlStateJson?: string;
} {
  const value = properties?.[STATE_PROPERTY];
  return value === undefined ? {} : { jqlStateJson: canonicalJson(value) };
}

/** Sets the incident's `clockwork.state` property (PUT /rest/api/3/issue/{id}/properties/{key}). */
export function createIssuePropertyAdapter(deps: IssuePropertyAdapterDeps): IssuePropertyWriter {
  return {
    async writeState(issueId, document) {
      // The PUT replaces the whole value, so a write repeated after an outage changes nothing.
      const response = await requestWithRetry(
        () =>
          deps.requestJira(
            route`/rest/api/3/issue/${issueId}/properties/${STATE_PROPERTY}`,
            jsonPut(document),
          ),
        deps.http,
      );
      ensureOk(response);
    },
  };
}
