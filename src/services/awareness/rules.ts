import type { AwarenessSignal } from '@clockwork/shared';
import { addHours, fromEpochMs, toEpochMs } from '@clockwork/shared/time';
import type { ObligationView } from '../../domain/obligations/view';
import { ValidationError } from '../../platform/errors';
import type { IncidentSnapshot } from '../incident/incidentReader';

// The limits on a recorded awareness (F13, ADR-44). Awareness may not be
// stated after the first decision or filing that rested on it, nor in the
// future, nor more than a day before the earliest sign Clockwork found.

const SKEW_MS = 2 * 60_000;

function earliestOf(instants: readonly string[]): string | null {
  if (instants.length === 0) return null;
  return fromEpochMs(Math.min(...instants.map(toEpochMs)));
}

function regimeOfKey(obligationKey: string): string | null {
  // Rule obligations are keyed `entity:regime:kind`; manual ones `manual:id`.
  const [first, regime] = obligationKey.split(':');
  return first === 'manual' || regime === undefined ? null : regime;
}

/** What a recording is checked against, for one loaded incident. */
export function awarenessRules(snapshot: IncidentSnapshot) {
  const { records, issue, now } = snapshot;
  const decided = records.decisions.length > 0 || records.submissions.length > 0;
  const latestAllowed =
    earliestOf([
      now,
      ...records.decisions.map((decision) => decision.decidedAt),
      ...records.decisions.flatMap((decision) =>
        decision.occurredAt === undefined ? [] : [decision.occurredAt],
      ),
      ...records.submissions.map((submission) => submission.submittedAt),
    ]) ?? now;

  function earliestAllowed(signals: readonly AwarenessSignal[]): string {
    const first = earliestOf([issue.createdAt, ...signals.map((signal) => signal.at)]);
    return addHours(first ?? issue.createdAt, -24);
  }

  return {
    decided,
    latestAllowed,
    earliestAllowed,

    /** Refuses an awareness in the future, after a decision or filing, or long before any sign. */
    checkTime(at: string, signals: readonly AwarenessSignal[]): void {
      const ms = toEpochMs(at);
      const skew = latestAllowed === now ? SKEW_MS : 0;
      if (ms > toEpochMs(latestAllowed) + skew) {
        throw new ValidationError(
          latestAllowed === now
            ? 'Awareness cannot be in the future.'
            : 'Awareness cannot be later than the first decision or filing that rested on it.',
        );
      }
      if (ms < toEpochMs(earliestAllowed(signals))) {
        throw new ValidationError(
          'Awareness cannot be more than a day before the earliest sign Clockwork found.',
        );
      }
    },

    /**
     * Refuses a correction that would take a regime out of scope while a
     * decision, notice or filing rests on it: those stand, and must stay explained.
     */
    checkScope(before: readonly ObligationView[], after: readonly ObligationView[]): void {
      const acted = new Set<string>([
        ...records.decisions.map((decision) => decision.regimeId),
        ...records.submissions.flatMap((submission) => regimeOfKey(submission.obligationKey) ?? []),
        ...snapshot.drafts.flatMap((draft) => regimeOfKey(draft.obligationKey) ?? []),
      ]);
      const remaining = new Set(after.map((obligation) => obligation.regime.id));
      const lost = before.find(
        (obligation) => acted.has(obligation.regime.id) && !remaining.has(obligation.regime.id),
      );
      if (lost) {
        throw new ValidationError(
          `At that time ${lost.regime.shortName} would no longer apply, but a decision, notice or filing already rests on it. Record the regime's outcome instead.`,
        );
      }
    },
  };
}
