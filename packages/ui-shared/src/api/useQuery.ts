import type { UiContractKey, ErrorBody, InputOf, OutputOf } from '@clockwork/shared';
import { useCallback, useEffect, useState } from 'react';
import { useClient } from '../platform/PlatformProvider';

export type QueryState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'success'; readonly data: T }
  | { readonly status: 'error'; readonly error: ErrorBody };

export type Query<T> = QueryState<T> & { readonly retry: () => void };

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
  const inputJson = JSON.stringify(input);
  const request = `${key}|${inputJson}|${attempt}`;

  useEffect(() => {
    let active = true;
    void client.invoke(key, JSON.parse(inputJson) as InputOf<K>).then((envelope) => {
      if (!active) return;
      setSettled({
        request,
        state: envelope.ok
          ? { status: 'success', data: envelope.data }
          : { status: 'error', error: envelope.error },
      });
    });
    return () => {
      active = false;
    };
  }, [client, key, inputJson, request]);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  const state: QueryState<OutputOf<K>> =
    settled?.request === request ? settled.state : { status: 'loading' };
  return { ...state, retry };
}
