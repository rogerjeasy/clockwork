import {
  envelopeSchema,
  failure,
  uiContracts,
  type Envelope,
  type InputOf,
  type OutputOf,
  type UiContractKey,
} from '@clockwork/shared';
import { COPY } from '../copy';
import type { Platform } from '../platform/types';

/** Typed access to every callable a surface may invoke: the key fixes the input and output types. */
export interface Client {
  invoke<K extends UiContractKey>(key: K, input: InputOf<K>): Promise<Envelope<OutputOf<K>>>;
}

// Shown when the failure happened before the backend assigned a request id.
export const CLIENT_REQUEST_ID = 'client';

export function createClient(platform: Platform): Client {
  return {
    async invoke(key, input) {
      let raw: unknown;
      try {
        raw = await platform.invoke(key, input);
      } catch {
        return failure({
          code: 'UPSTREAM_UNAVAILABLE',
          message: COPY.error.network,
          retryable: true,
          requestId: CLIENT_REQUEST_ID,
        });
      }
      const parsed = envelopeSchema(uiContracts[key].output).safeParse(raw);
      if (!parsed.success) {
        return failure({
          code: 'INTERNAL',
          message: COPY.error.unexpected,
          retryable: true,
          requestId: CLIENT_REQUEST_ID,
        });
      }
      return parsed.data as Envelope<OutputOf<typeof key>>;
    },
  };
}
