import type { SignalKind, SignalSource } from '@clockwork/shared';

/**
 * A sign cited by a person recording awareness. It holds where the sign is and
 * when, never its words: the chain is permanent and read by people who may not
 * be allowed to open a restricted comment, page or pull request (F13).
 */
export interface CitedSignal {
  readonly id: string;
  readonly kind: SignalKind;
  readonly source: SignalSource;
  readonly at: string;
  readonly link: string | null;
}

/**
 * Awareness as a person recorded it (F13, ADR-44): corrected to a stated time,
 * or kept with a reason. For `kept`, `at` is the awareness that was kept.
 */
export interface AwarenessStatement {
  readonly id: string;
  readonly outcome: 'corrected' | 'kept';
  readonly at: string;
  readonly previousAt: string;
  readonly recordedAt: string;
  readonly recordedBy: string;
  readonly reason: string;
  readonly signals: readonly CitedSignal[];
  /** Every credible sign before awareness the person was shown, by id: what "reviewed" covers. */
  readonly seenSignalIds: readonly string[];
  readonly unavailableSources: readonly SignalSource[];
  readonly signalsHash: string;
}
