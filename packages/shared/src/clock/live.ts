import type { ObligationState } from '../contracts/v1/board';
import { toEpochMs } from '../time';
import { timingOf, type Timing } from './timing';

/** What live re-derivation needs from a board obligation. */
export interface LiveInput {
  readonly key: string;
  readonly state: ObligationState;
  readonly timing: Timing | null;
  readonly awaitingDecision: boolean;
  readonly startedAt: string | null;
  readonly dueAt: string | null;
  readonly mode: 'hard' | 'soft';
}

const TIMED: ReadonlySet<ObligationState> = new Set([
  'running',
  'due_soon',
  'overdue',
  'target',
  'target_passed',
  'needs_decision',
]);

/**
 * The state at `now` for a board evaluated earlier, using the engine's own
 * timing rule. Only time-driven states move; recorded ones (paused, submitted,
 * not required) change only when the board is reloaded.
 */
export function liveState(
  obligation: LiveInput,
  now: string,
): { state: ObligationState; timing: Timing | null } {
  const { startedAt, dueAt, mode } = obligation;
  // Overdue is absorbing: time only moves forward, so only a new board (an
  // extension, a submission) can make a deadline not overdue again.
  if (obligation.state === 'overdue') return { state: 'overdue', timing: 'overdue' };
  if (!TIMED.has(obligation.state) || startedAt === null || dueAt === null) {
    return { state: obligation.state, timing: obligation.timing };
  }
  const timing = timingOf({ startedAt, dueAt, mode, now });
  if (!obligation.awaitingDecision) return { state: timing, timing };
  return { state: timing === 'overdue' ? 'overdue' : 'needs_decision', timing };
}

// DESIGN.md S2: overdue rows pin to the top, then decisions needed, then
// everything running by due time; waiting and finished rows sink.
const RANK: Record<ObligationState, number> = {
  overdue: 0,
  needs_decision: 1,
  due_soon: 2,
  running: 2,
  target: 2,
  target_passed: 2,
  paused: 2,
  not_started: 3,
  submitted: 4,
  amended: 4,
  not_required: 5,
};

const SETTLED: ReadonlySet<ObligationState> = new Set(['submitted', 'amended', 'not_required']);

/** True where nothing is left to do: filed, amended, or found not required. */
export function isSettled(state: ObligationState): boolean {
  return SETTLED.has(state);
}

/**
 * Every state in board order, broken into a strict order where the board ties
 * them: the summary strip's counts, and an incident's one state in JQL.
 */
export const STATE_URGENCY = [
  'overdue',
  'needs_decision',
  'due_soon',
  'running',
  'target_passed',
  'target',
  'paused',
  'not_started',
  'submitted',
] as const satisfies readonly ObligationState[];

/** Sorts board rows: by rank, then soonest due (undated last), then key for stability. */
export function boardOrder(
  a: Pick<LiveInput, 'key' | 'state' | 'dueAt'>,
  b: Pick<LiveInput, 'key' | 'state' | 'dueAt'>,
): number {
  const due = (row: typeof a) => (row.dueAt === null ? Infinity : toEpochMs(row.dueAt));
  return RANK[a.state] - RANK[b.state] || due(a) - due(b) || a.key.localeCompare(b.key);
}
