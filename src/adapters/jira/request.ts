import type { Route } from '@forge/api';
import type { ResponseLike } from '../http';

/** A product request: `api.asApp().requestJira` or `api.asUser().requestJira`. */
export type JiraRequest = (
  path: Route,
  init?: {
    readonly method: string;
    readonly headers: Record<string, string>;
    /** Absent on a DELETE, which sends nothing. */
    readonly body?: string;
  },
) => Promise<ResponseLike>;

/** The options for a JSON write. */
export function jsonPost(body: unknown) {
  return {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/** The options for a JSON update. */
export function jsonPut(body: unknown) {
  return { ...jsonPost(body), method: 'PUT' };
}
