import type { UiContractKey, ErrorBody, InputOf, OutputOf } from '@clockwork/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useClient } from '../platform/PlatformProvider';
import { type QueryOptions, useQuery, type Query } from './useQuery';

export interface LiveView<K extends UiContractKey> {
  /** The first load, for the loading, error and no-access states. */
  readonly query: Query<OutputOf<K>>;
  /** The newest view: an action's answer or a refresh, else the first load; null while loading. */
  readonly view: OutputOf<K> | null;
  /** What the last action did, until dismissed or replaced. */
  readonly notice: string | null;
  /** Shows a view an action returned, with a notice. */
  replace: (view: OutputOf<K>, notice: string | null) => void;
  /** Reads the view again, keeping the one shown; resolves with the error if it failed. */
  refresh: () => Promise<ErrorBody | null>;
  dismissNotice: () => void;
}

/**
 * A view that stays live (the Impact and Classify tabs). It loads once, then
 * refreshes in place whenever `liveVersion` changes: the last view stays on
 * screen while a newer one is fetched, and a view older than the one shown is
 * dropped, whatever order answers arrive in.
 */
export function useLiveView<K extends UiContractKey>(
  key: K,
  input: InputOf<K>,
  liveVersion: number,
  options: QueryOptions = {},
): LiveView<K> {
  const query = useQuery(key, input, options);
  const client = useClient();
  const [shown, setShown] = useState<{ view: OutputOf<K>; notice: string | null } | null>(null);
  const issued = useRef(0);
  const latest = useRef(0);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const inputJson = JSON.stringify(input);

  const show = useCallback((sequence: number, view: OutputOf<K>, notice: string | null) => {
    if (!mounted.current || sequence <= latest.current) return;
    latest.current = sequence;
    setShown({ view, notice });
  }, []);

  const refresh = useCallback(() => {
    issued.current += 1;
    const sequence = issued.current;
    return client.invoke(key, JSON.parse(inputJson) as InputOf<K>).then((envelope) => {
      if (envelope.ok) show(sequence, envelope.data, null);
      return envelope.ok ? null : envelope.error;
    });
  }, [client, key, inputJson, show]);

  useEffect(() => {
    // The first render is the initial load; later versions are live refreshes.
    if (liveVersion > 0) void refresh();
  }, [liveVersion, refresh]);

  return {
    query,
    view: shown?.view ?? (query.status === 'success' ? query.data : null),
    notice: shown?.notice ?? null,
    replace: (view, notice) => {
      issued.current += 1;
      show(issued.current, view, notice);
    },
    refresh,
    dismissNotice: () => {
      setShown((current) => current && { ...current, notice: null });
    },
  };
}
