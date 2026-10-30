/** The parts of an obligation, on the board or in the engine, that bound its submission time. */
export interface SubmittableObligation {
  readonly startedAt: string | null;
  readonly clocks: readonly { readonly id: string; readonly anchor: { readonly event: string } }[];
  readonly escalation: { readonly window: { readonly clockId: string } | null };
}

/**
 * A device clock a little ahead of the server is skew, not a future time; up
 * to this much is accepted and recorded as the server's time (ADR-22).
 */
export const SUBMISSION_SKEW_MS = 2 * 60_000;

/**
 * The earliest time a submission can state (ADR-22). A report that follows
 * another cannot be filed before it. Anything else may have been filed from
 * awareness on: a decision or a hand-added obligation is often entered in
 * Clockwork after the notice went out, so its anchor is no floor.
 */
export function earliestSubmission(obligation: SubmittableObligation, awarenessAt: string): string {
  const governing = obligation.clocks.find(
    (clock) => clock.id === obligation.escalation.window?.clockId,
  );
  return governing?.anchor.event === 'submission' && obligation.startedAt !== null
    ? obligation.startedAt
    : awarenessAt;
}
