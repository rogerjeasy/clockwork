import type { UiContractKey, Envelope, ErrorBody, InputOf, OutputOf } from '@clockwork/shared';
import { useCallback, useState } from 'react';
import { useClient } from '../platform/PlatformProvider';

export interface Mutation<K extends UiContractKey> {
  /** Runs the callable; the caller supplies the idempotency key so a retry reuses it. */
  readonly run: (input: InputOf<K>) => Promise<Envelope<OutputOf<K>>>;
  readonly pending: boolean;
  readonly error: ErrorBody | null;
}

/** Calls one mutating callable and tracks whether it is running and how it failed. */
export function useMutation<K extends UiContractKey>(key: K): Mutation<K> {
  const client = useClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorBody | null>(null);
  const run = useCallback(
    async (input: InputOf<K>) => {
      setPending(true);
      setError(null);
      const envelope = await client.invoke(key, input);
      setPending(false);
      if (!envelope.ok) setError(envelope.error);
      return envelope;
    },
    [client, key],
  );
  return { run, pending, error };
}
