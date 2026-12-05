import type { ObligationState, ObligationView } from './view';

const DONE: ReadonlySet<ObligationState> = new Set(['submitted', 'not_required']);

/**
 * Whether an obligation is still owed: not filed and not found not required.
 * A deadline missed before a downgrade is history, not something anyone can
 * still act on, so the wall and the portfolio leave it out.
 */
export function stillOwed(obligation: ObligationView): boolean {
  return !DONE.has(obligation.state) && obligation.missedBeforeDowngrade === null;
}

// A statutory deadline that runs now: awaiting its decision, counting down or
// passed. Approval and filing happen while the notice is in one of these.
const OWED_NOW: ReadonlySet<ObligationState> = new Set([
  'needs_decision',
  'running',
  'due_soon',
  'overdue',
]);

/**
 * Whether an obligation keeps its incident from moving to a Done status: the
 * one rule for the workflow guard and the panel's soft guard (F11, ADR-40).
 * Only a hard deadline owed now blocks. A report that waits on an earlier one
 * (`not_started`) can be weeks away, a soft target has no deadline to miss,
 * and a pause is a recorded legal hold that can outlast the incident.
 */
export function blocksClosing(obligation: ObligationView): boolean {
  return obligation.mode === 'hard' && OWED_NOW.has(obligation.state) && stillOwed(obligation);
}
