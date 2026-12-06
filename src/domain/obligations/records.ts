import type { Role, SubmissionChannel } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import type { AwarenessStatement } from '../awareness/statement';
import type { DrillRecord } from '../drill/drill';
import type { Decision } from './decisions';

/** A recorded submission to a counterpart; it closes the obligation and anchors dependants. */
export interface Submission {
  readonly id: string;
  readonly obligationKey: string;
  /**
   * When the notice was sent, as the person states it (a regulator's receipt
   * can predate the recording). Never later than `recordedAt`, never before
   * the clock started; it is the legal anchor.
   */
  readonly submittedAt: string;
  /** Clockwork's own time of recording, kept beside the stated time. */
  readonly recordedAt: string;
  readonly recordedBy: string;
  readonly channel: SubmissionChannel;
  /** The regulator's reference, when it gave one. */
  readonly reference: string | null;
  /** The saved version of the notice that was filed, when recorded from the draft (F5.2 E8). */
  readonly draft?: { readonly version: number; readonly contentHash: string } | undefined;
  /**
   * Filed without the approvals its rule requires (F6 A5): the roles missing on
   * the text filed, and the reason the person gave.
   */
  readonly unapproved?: { readonly roles: readonly Role[]; readonly reason: string } | undefined;
}

/** A pause of a pausable obligation; `resumedAt` is null while it lasts. */
export interface Pause {
  readonly id: string;
  readonly obligationKey: string;
  readonly pausedAt: string;
  readonly resumedAt: string | null;
  readonly reason: string;
  /**
   * The law-enforcement statement it rests on (45 CFR 164.412, ADR-41): an
   * oral one delays for at most the rule's limit unless a written one
   * follows; a written one for the period it states, ending at `until`.
   */
  readonly statement?: 'oral' | 'written' | undefined;
  readonly until?: string | undefined;
}

/** A granted extension: a new due instant with its justification (the original is kept). */
export interface Extension {
  readonly id: string;
  readonly obligationKey: string;
  /**
   * The clock whose deadline was extended. The extension applies only while
   * that clock governs: a later decision that makes another clock govern
   * (classification after a backstop) is not silently extended. Null when the
   * deadline was set by hand.
   */
  readonly clockId: string | null;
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
  /** The contract clause it tracks, when added from the Impact tab (D16). */
  readonly contractId?: string | undefined;
}

/** The key that identifies an obligation across evaluations and storage. */
export function obligationKey(entityId: string, regimeId: string, kind: string): string {
  return `${entityId}:${regimeId}:${kind}`;
}

/** The key of a hand-added obligation. */
export function manualObligationKey(id: string): string {
  return `manual:${id}`;
}

/** Everything recorded for one incident. */
export interface IncidentRecords {
  /** The legal entities evaluated for this incident; null means every entity (ADR-12). */
  readonly entityIds: readonly string[] | null;
  readonly decisions: readonly Decision[];
  readonly submissions: readonly Submission[];
  readonly pauses: readonly Pause[];
  readonly extensions: readonly Extension[];
  readonly manualObligations: readonly ManualObligation[];
  /** Present when the incident is a drill (F10, ADR-39): its time runs on the drill's timeline. */
  readonly drill?: DrillRecord | undefined;
  /** The latest awareness a person recorded (F13, ADR-44); absent while the issue's creation stands. */
  readonly awareness?: AwarenessStatement | undefined;
}

/** Everything the engine needs about one incident: its records and awareness anchor. */
export interface IncidentRecord extends IncidentRecords {
  readonly awarenessAt: string;
}

export interface EvaluateInput {
  readonly profile: EntityProfile;
  readonly regimes: readonly Regime[];
  readonly incident: IncidentRecord;
  readonly now: string;
}
