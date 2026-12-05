import type { Role } from '@clockwork/shared';
import type { Citation, DecisionKind } from '@clockwork/shared/rules';
import { fromEpochMs, toEpochMs } from '@clockwork/shared/time';
import type { Relief } from '../time/due';
import type { ClockView } from './clocks';
import type { Decision } from './decisions';
import { pauseWindows, type ActivePause } from './pauses';
import type { Extension, Pause } from './records';
import { crossedThresholds, timingOf, type Timing } from './timing';

/** The single state shown on a lozenge, counted on the summary strip and used for sorting. */
export type ObligationState =
  | 'needs_decision'
  | 'not_started'
  | 'running'
  | 'due_soon'
  | 'overdue'
  | 'paused'
  | 'target'
  | 'target_passed'
  | 'submitted'
  | 'not_required';

export type Counterpart =
  | {
      readonly kind: 'regulator';
      readonly name: string;
      readonly shortName: string;
      readonly zone: string;
    }
  | { readonly kind: 'party'; readonly name: string }
  | { readonly kind: 'missing_regulator'; readonly regulator: string };

export interface RegimeRef {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly shortName: string;
}

export interface Adjustments {
  readonly extension: Extension | null;
  /** Total length of finished pauses, added to the due time. */
  readonly pausedMs: number;
  readonly activePause: ActivePause | null;
}

/** Everything the board, the agent and the evidence record need about one obligation. */
export interface ObligationView {
  readonly key: string;
  readonly entityId: string | null;
  readonly regime: RegimeRef;
  readonly kind: string;
  readonly label: string;
  readonly counterpart: Counterpart;
  readonly ownerRole: Role | null;
  readonly ownerAccount: string | null;
  readonly approvals: readonly Role[];
  readonly decisionKind: DecisionKind | null;
  /** True while the decision is pending; clocks with known anchors still run (design D2). */
  readonly awaitingDecision: boolean;
  readonly decision: Decision | null;
  /**
   * The stated event time the clocks run from (ADR-42): the earliest any
   * decision states, which the latest decision may not repeat. Absent where
   * the decisions state none.
   */
  readonly statedAt?: string;
  /**
   * The deadline that had already passed, unmet, when a later decision made the
   * obligation not required. A downgrade can end an obligation; it can never
   * hide that a deadline was missed first.
   */
  readonly missedBeforeDowngrade: string | null;
  readonly state: ObligationState;
  readonly timing: Timing | null;
  readonly startedAt: string | null;
  readonly dueAt: string | null;
  readonly mode: 'hard' | 'soft';
  readonly pausable: boolean;
  /** The obligation kind whose submission this one waits for. */
  readonly dependsOn: string | null;
  readonly clocks: readonly ClockView[];
  readonly source:
    | { readonly kind: 'rule' }
    | {
        readonly kind: 'manual';
        readonly createdBy: string;
        readonly createdAt: string;
        /** The contract clause it tracks, when added from the Impact tab. */
        readonly contractId?: string | undefined;
      };
  readonly adjustments: Adjustments;
  readonly relief: (Relief & { readonly citation: Citation }) | null;
  readonly escalation: {
    readonly thresholds: readonly number[];
    readonly crossed: readonly number[];
    /**
     * The window the thresholds were measured on. The tick records fired
     * thresholds per window, so when a different clock starts to govern (a
     * backstop giving way to the classification clock, an extension) its owner
     * is chased afresh (design D9).
     */
    readonly window: EscalationWindow | null;
  };
}

/** An obligation as every surface and file names it: "DORA · Initial notification". */
export function obligationTitle(obligation: Pick<ObligationView, 'regime' | 'label'>): string {
  return `${obligation.regime.shortName} · ${obligation.label}`;
}

/** Whom the notice goes to, in full; a regulator not named yet reads by its key. */
export function counterpartName(obligation: Pick<ObligationView, 'counterpart'>): string {
  const { counterpart } = obligation;
  if (counterpart.kind === 'regulator') return counterpart.name;
  return counterpart.kind === 'party' ? counterpart.name : counterpart.regulator;
}

/** Identifies the clock window that escalation thresholds are measured on. */
export interface EscalationWindow {
  readonly clockId: string;
  readonly startedAt: string;
  readonly dueAt: string;
}

export interface AdjustInput {
  readonly key: string;
  /** The governing clock; extensions of any other clock are ignored. Null for manual deadlines. */
  readonly clockId: string | null;
  /** Pauses count only on a clock the rule marks pausable; others are ignored. */
  readonly pausable: boolean;
  readonly pauses: readonly Pause[];
  readonly extensions: readonly Extension[];
  readonly now: string;
  /** The regulator's zone and the rule's limit on an oral statement's pause (164.412(b)). */
  readonly zone: string;
  readonly oralLimitDays: number | null;
}

/**
 * Applies the latest extension and every finished pause to a computed due
 * time. An active pause freezes the obligation only if it began before the
 * deadline: pausing after a deadline passed can never hide that it was missed.
 */
export function adjustDue(
  baseDueAt: string,
  input: AdjustInput,
): { dueAt: string; adjustments: Adjustments } {
  const pauses = input.pausable
    ? input.pauses.filter((pause) => pause.obligationKey === input.key)
    : [];
  const extension =
    input.extensions
      .filter(
        (candidate) =>
          candidate.obligationKey === input.key &&
          (candidate.clockId === null || candidate.clockId === input.clockId),
      )
      .toSorted((a, b) => toEpochMs(a.grantedAt) - toEpochMs(b.grantedAt))
      .at(-1) ?? null;
  const { pausedMs, active } = pauseWindows(pauses, input);
  const dueMs = toEpochMs(extension?.dueAt ?? baseDueAt) + pausedMs;
  const activePause = active !== null && toEpochMs(active.pausedAt) < dueMs ? active : null;
  return { dueAt: fromEpochMs(dueMs), adjustments: { extension, pausedMs, activePause } };
}

export interface StateInput {
  readonly submitted: boolean;
  readonly notRequired: boolean;
  /** Not required now, but its deadline passed unmet before the downgrade. */
  readonly missedBeforeDowngrade: boolean;
  readonly awaitingDecision: boolean;
  readonly activePause: ActivePause | null;
  /** The governing window, or null when no clock can run yet. */
  readonly window: { readonly startedAt: string; readonly dueAt: string } | null;
  readonly mode: 'hard' | 'soft';
  readonly thresholds: readonly number[];
  readonly now: string;
}

export interface DerivedState {
  readonly state: ObligationState;
  readonly timing: Timing | null;
  readonly crossed: readonly number[];
}

/**
 * Derives the state from the records and `now` (ARCHITECTURE.md §7.4). A pending
 * decision outranks the timing, except that an overdue clock shows as overdue:
 * the law does not wait for the decision.
 */
export function deriveState(input: StateInput): DerivedState {
  const quiet = (state: ObligationState): DerivedState => ({ state, timing: null, crossed: [] });
  if (input.submitted) return quiet('submitted');
  // Shown as overdue but not chased again: the owner was chased before the downgrade.
  if (input.notRequired && input.missedBeforeDowngrade) {
    return { state: 'overdue', timing: 'overdue', crossed: [] };
  }
  if (input.notRequired) return quiet('not_required');
  if (input.activePause) return quiet('paused');
  if (!input.window) return quiet(input.awaitingDecision ? 'needs_decision' : 'not_started');
  const window = { ...input.window, now: input.now };
  const timing = timingOf({ ...window, mode: input.mode });
  const crossed =
    input.mode === 'hard' ? crossedThresholds({ ...window, thresholds: input.thresholds }) : [];
  if (!input.awaitingDecision) return { state: timing, timing, crossed };
  return { state: timing === 'overdue' ? 'overdue' : 'needs_decision', timing, crossed };
}
