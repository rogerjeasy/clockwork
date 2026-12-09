import { AsyncLocalStorage } from 'node:async_hooks';
import { ConsentRequired } from './errors';

// Forge's MCP server documents a known issue: a third-party MCP client's
// asUser() calls fail until the user has a consent entry for the app under
// Connected apps. Inside a Rovo action or MCP tool, Clockwork reads that
// failure as missing consent and says how to grant it. It never retries as
// the app (ARCHITECTURE.md §15). Elsewhere the watch changes nothing.

type Consent = 'unknown' | 'granted' | 'refused';

const invocation = new AsyncLocalStorage<{ consent: Consent }>();

const refusal = (status: number) => status === 401 || status === 403;

/** Runs one action invocation with its own watch on the user's consent. */
export function underConsentWatch<T>(run: () => Promise<T>): Promise<T> {
  return invocation.run({ consent: 'unknown' }, run);
}

/**
 * Wraps a request made as the user. Inside an action, Forge's authentication
 * error is missing consent on any call; a 401 or 403 is missing consent on
 * the invocation's first call, and on every call after that one was refused.
 */
export function watchConsent<A extends unknown[], R extends { readonly status: number }>(
  request: (...args: A) => Promise<R>,
  isConsentError: (error: unknown) => boolean,
): (...args: A) => Promise<R> {
  return async (...args) => {
    const state = invocation.getStore();
    if (!state) return request(...args);
    const first = state.consent === 'unknown';
    if (first) state.consent = 'granted';
    let response: R;
    try {
      response = await request(...args);
    } catch (error) {
      if (isConsentError(error)) throw new ConsentRequired({ cause: error });
      throw error;
    }
    if (first && refusal(response.status)) state.consent = 'refused';
    if (state.consent === 'refused' && refusal(response.status)) throw new ConsentRequired();
    return response;
  };
}

/**
 * Wraps a request made as the user outside an action (the awareness review's
 * sources, ADR-44): Forge's authentication error, raised when the person has
 * not allowed a scope the app added since they last did, becomes
 * ConsentRequired. Retrying cannot grant it, and it is not an outage.
 */
export function consentRefusal<A extends unknown[], R>(
  request: (...args: A) => Promise<R>,
  isConsentError: (error: unknown) => boolean,
): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return await request(...args);
    } catch (error) {
      if (isConsentError(error)) throw new ConsentRequired({ cause: error });
      throw error;
    }
  };
}
