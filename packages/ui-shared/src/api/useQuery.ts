import {
  uiContracts,
  type UiContractKey,
  type ErrorBody,
  type InputOf,
  type OutputOf,
} from '@clockwork/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useClient } from '../platform/PlatformProvider';

export type QueryState<T> =
  /** `waiting`: a retryable upstream error, being tried again on its own. */
  | { readonly status: 'loading'; readonly waiting?: ErrorBody }
  /** `stale`: the last answer this tab saw, shown while a fresh one loads. */
  | { readonly status: 'success'; readonly data: T; readonly stale?: boolean }
  | { readonly status: 'error'; readonly error: ErrorBody };

export type Query<T> = QueryState<T> & { readonly retry: () => void };

// In the first minute after install Forge SQL is still being provisioned, and
// a Jira or store outage is often brief: a retryable upstream error is tried
// again on its own, this far apart (a minute in all), before it is shown with
// Try again. One schedule for every surface.
const WAITS_MS = [2000, 4000, 8000, 16_000, 30_000] as const;

const waitsOut = (error: ErrorBody) => error.retryable && error.code === 'UPSTREAM_UNAVAILABLE';

// The last answer is kept for the tab's session, so reopening an incident or
// a page shows it at once while the fresh one loads ("the summary strip
// renders first, from cached state", docs/standards/ui.md). Session storage:
// nothing outlives the tab. A sandbox that refuses storage just skips it.
const CACHE_PREFIX = 'cw:query:v1|';

function readCache<K extends UiContractKey>(key: K, cacheKey: string): OutputOf<K> | undefined {
  try {
    const text = globalThis.sessionStorage.getItem(CACHE_PREFIX + cacheKey);
    if (text === null) return undefined;
    const parsed = uiContracts[key].output.safeParse(JSON.parse(text));
    return parsed.success ? (parsed.data as OutputOf<K>) : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(cacheKey: string, data: unknown): void {
  try {
    globalThis.sessionStorage.setItem(CACHE_PREFIX + cacheKey, JSON.stringify(data));
  } catch {
    // Storage full or refused: the cache is an optimisation only.
  }
}

export interface QueryOptions {
  /**
   * Who and where the answer is for, such as the account and the issue key.
   * Given, the last answer is shown at once while a fresh one loads.
   */
  readonly cacheScope?: string | undefined;
  /**
   * Loads again whenever this changes, such as a count of live updates, so
   * the answer keeps up without remounting the component that reads it.
   */
  readonly refresh?: string | undefined;
}

/**
 * Loads one callable and tracks loading, success and error. State is stored
 * against the request it answers, so a changed input or a retry reads as
 * loading without a synchronous reset inside the effect.
 */
export function useQuery<K extends UiContractKey>(
  key: K,
  input: InputOf<K>,
  options: QueryOptions = {},
): Query<OutputOf<K>> {
  const client = useClient();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    request: string;
    /** The callable and input it answered, whatever the attempt or refresh. */
    asked: string;
    state: QueryState<OutputOf<K>>;
  } | null>(null);
  // The error being waited out, shown while the next try is under way too.
  const [waiting, setWaiting] = useState<ErrorBody | null>(null);
  const tries = useRef(0);
  const inputJson = JSON.stringify(input);
  const asked = `${key}|${inputJson}`;
  const request = `${asked}|${attempt}|${options.refresh ?? ''}`;
  const cacheKey =
    options.cacheScope === undefined ? undefined : `${key}|${options.cacheScope}|${inputJson}`;
  const [cached] = useState(() => (cacheKey === undefined ? undefined : readCache(key, cacheKey)));

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void client.invoke(key, JSON.parse(inputJson) as InputOf<K>).then((envelope) => {
      if (!active) return;
      const wait = envelope.ok ? undefined : WAITS_MS[tries.current];
      if (!envelope.ok && wait !== undefined && waitsOut(envelope.error)) {
        tries.current += 1;
        setWaiting(envelope.error);
        setSettled({ request, asked, state: { status: 'loading', waiting: envelope.error } });
        timer = setTimeout(() => {
          setAttempt((n) => n + 1);
        }, wait);
        return;
      }
      tries.current = 0;
      setWaiting(null);
      if (envelope.ok && cacheKey !== undefined) writeCache(cacheKey, envelope.data);
      setSettled({
        request,
        asked,
        state: envelope.ok
          ? { status: 'success', data: envelope.data }
          : { status: 'error', error: envelope.error },
      });
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [client, key, inputJson, request, asked, cacheKey]);

  const retry = useCallback(() => {
    tries.current = 0;
    setWaiting(null);
    setAttempt((n) => n + 1);
  }, []);
  const state: QueryState<OutputOf<K>> =
    settled?.request === request
      ? settled.state
      : // A refresh keeps the last answer on screen while the next one loads.
        settled?.asked === asked && settled.state.status === 'success'
        ? { status: 'success', data: settled.state.data, stale: true }
        : cached !== undefined && settled === null
          ? { status: 'success', data: cached, stale: true }
          : waiting === null
            ? { status: 'loading' }
            : { status: 'loading', waiting };
  return { ...state, retry };
}
