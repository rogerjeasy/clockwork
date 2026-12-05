import type { UiContractKey, ErrorBody, InputOf, OutputOf } from '@clockwork/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useClient } from '../platform/PlatformProvider';

export type QueryState<T> =
  /** `waiting`: a retryable upstream error, being tried again on its own. */
  | { readonly status: 'loading'; readonly waiting?: ErrorBody }
  | { readonly status: 'success'; readonly data: T }
  | { readonly status: 'error'; readonly error: ErrorBody };

export type Query<T> = QueryState<T> & { readonly retry: () => void };

// In the first minute after install Forge SQL is still being provisioned, and
// a Jira or store outage is often brief: a retryable upstream error is tried
// again on its own, this far apart (a minute in all), before it is shown with
// Try again. One schedule for every surface.
const WAITS_MS = [2000, 4000, 8000, 16_000, 30_000] as const;

const waitsOut = (error: ErrorBody) => error.retryable && error.code === 'UPSTREAM_UNAVAILABLE';

/**
 * Loads one callable and tracks loading, success and error. State is stored
 * against the request it answers, so a changed input or a retry reads as
 * loading without a synchronous reset inside the effect.
 */
export function useQuery<K extends UiContractKey>(key: K, input: InputOf<K>): Query<OutputOf<K>> {
  const client = useClient();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    request: string;
    state: QueryState<OutputOf<K>>;
  } | null>(null);
  // The error being waited out, shown while the next try is under way too.
  const [waiting, setWaiting] = useState<ErrorBody | null>(null);
  const tries = useRef(0);
  const inputJson = JSON.stringify(input);
  const request = `${key}|${inputJson}|${attempt}`;

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void client.invoke(key, JSON.parse(inputJson) as InputOf<K>).then((envelope) => {
      if (!active) return;
      const wait = envelope.ok ? undefined : WAITS_MS[tries.current];
      if (!envelope.ok && wait !== undefined && waitsOut(envelope.error)) {
        tries.current += 1;
        setWaiting(envelope.error);
        setSettled({ request, state: { status: 'loading', waiting: envelope.error } });
        timer = setTimeout(() => {
          setAttempt((n) => n + 1);
        }, wait);
        return;
      }
      tries.current = 0;
      setWaiting(null);
      setSettled({
        request,
        state: envelope.ok
          ? { status: 'success', data: envelope.data }
          : { status: 'error', error: envelope.error },
      });
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [client, key, inputJson, request]);

  const retry = useCallback(() => {
    tries.current = 0;
    setWaiting(null);
    setAttempt((n) => n + 1);
  }, []);
  const state: QueryState<OutputOf<K>> =
    settled?.request === request
      ? settled.state
      : waiting === null
        ? { status: 'loading' }
        : { status: 'loading', waiting };
  return { ...state, retry };
}
