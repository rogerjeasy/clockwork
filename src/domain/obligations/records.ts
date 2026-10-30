import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import type { Decision } from './decisions';

/** A recorded submission to a counterpart; it closes the obligation and anchors dependants. */
export interface Submission {
  readonly id: string;
  readonly obligationKey: string;
  readonly submittedAt: string;
}

/** A pause of a pausable obligation; `resumedAt` is null while it lasts. */
export interface Pause {
  readonly id: string;
  readonly obligationKey: string;
  readonly pausedAt: string;
  readonly resumedAt: string | null;
  readonly reason: string;
}

/** A granted extension: a new due instant with its justification (the original is kept). */
export interface Extension {
  readonly id: string;
  readonly obligationKey: string;
  readonly dueAt: string;
  readonly grantedAt: string;
  readonly grantedBy: string;
  readonly reason: string;
}

/** An obligation the rule library does not cover, added by hand (the `manual` regime). */
export interface ManualObligation {
  readonly id: string;
  readonly label: string;
  readonly counterpart: string;
  readonly dueAt: string;
  readonly ownerAccount: string | null;
  readonly createdAt: string;
  readonly createdBy: string;
}

/** The key that identifies an obligation across evaluations and storage. */
export function obligationKey(entityId: string, regimeId: string, kind: string): string {
  return `${entityId}:${regimeId}:${kind}`;
}

/** The key of a hand-added obligation. */
export function manualObligationKey(id: string): string {
  return `manual:${id}`;
}

/** Everything recorded about one incident that the engine needs. */
export interface IncidentRecord {
  readonly awarenessAt: string;
  /** The legal entities evaluated for this incident; null means every entity (ADR-12). */
  readonly entityIds: readonly string[] | null;
  readonly decisions: readonly Decision[];
  readonly submissions: readonly Submission[];
  readonly pauses: readonly Pause[];
  readonly extensions: readonly Extension[];
  readonly manualObligations: readonly ManualObligation[];
}

export interface EvaluateInput {
  readonly profile: EntityProfile;
  readonly regimes: readonly Regime[];
  readonly incident: IncidentRecord;
  readonly now: string;
}
