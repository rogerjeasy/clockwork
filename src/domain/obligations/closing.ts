import type { ObligationState, ObligationView } from './view';

const DONE: ReadonlySet<ObligationState> = new Set(['submitted', 'not_required']);

/**
 * Whether an obligation is still owed: not filed and not found not required.
 * A deadline missed before a downgrade is history, not something anyone can
 * still act on, so the portfolio and the guard leave it out, as the wall does.
 */
export function stillOwed(obligation: ObligationView): boolean {
  return !DONE.has(obligation.state) && obligation.missedBeforeDowngrade === null;
}

/**
 * Whether an obligation keeps its incident from moving to a Done status (F11
 * workflow guard). A paused obligation does not: the pause is a recorded legal
 * hold, such as a law-enforcement delay, that can outlast the incident.
 */
export function blocksClosing(obligation: ObligationView): boolean {
  return stillOwed(obligation) && obligation.state !== 'paused';
}
