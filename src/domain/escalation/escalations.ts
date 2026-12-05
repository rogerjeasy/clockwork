import { toEpochMs } from '@clockwork/shared/time';
import type { Evaluation } from '../evaluate';
import type { RecordChange } from '../evidence/changes';
import type { EscalationWindow, ObligationView } from '../obligations/view';

/** An obligation whose owner is due to be chased, at the highest threshold it has crossed. */
export interface Escalation {
  readonly obligation: ObligationView;
  readonly window: EscalationWindow;
  /** The extension that set the deadline, if any: a new deadline is chased afresh. */
  readonly extensionId: string | null;
  /** 0.5, 0.75, 0.9 of the clock elapsed, or 1 for overdue. */
  readonly threshold: number;
  /**
   * Unique per obligation, clock window and threshold. It derives the
   * idempotency key, so a duplicated or late tick can never chase anyone twice.
   */
  readonly key: string;
}

/** The highest threshold recorded for each obligation's clock window. */
export type FiredEscalations = ReadonlyMap<string, number>;

/**
 * A window is the governing clock, its start and the extension in force
 * (design D9): a different clock or a granted extension is chased afresh. The
 * due time is left out, because pauses, calendar fixes and regime versions
 * move it without anyone needing to be chased again.
 */
function windowKey(
  obligationKey: string,
  window: Pick<EscalationWindow, 'clockId' | 'startedAt'>,
  extensionId: string | null,
): string {
  return `esc:${obligationKey}:${window.clockId}@${window.startedAt}+${extensionId ?? 'base'}`;
}

/** What an incident's changes already record, for `escalationsDue`. */
export function firedEscalations(changes: readonly RecordChange[]): FiredEscalations {
  const fired = new Map<string, number>();
  for (const change of changes) {
    if (change.kind !== 'escalation') continue;
    const key = windowKey(change.obligationKey, change, change.extensionId);
    fired.set(key, Math.max(fired.get(key) ?? 0, change.threshold));
  }
  return fired;
}

/** When a window crossed a threshold; 1 is the deadline itself. */
function crossedAt(window: EscalationWindow, threshold: number): number {
  const start = toEpochMs(window.startedAt);
  return start + threshold * (toEpochMs(window.dueAt) - start);
}

const iso = (ms: number) => new Date(Math.round(ms)).toISOString();

/** The instant a window crosses a threshold (1 is the deadline). */
export function thresholdCrossedAt(window: EscalationWindow, threshold: number): string {
  return iso(crossedAt(window, threshold));
}

/**
 * The next instant after `now` at which any obligation's clock crosses one of
 * its thresholds or its deadline; null when none will. A drill's beat wakes
 * then, so its escalations fire on time however fast its clock runs (ADR-39).
 */
export function nextCrossing(obligations: readonly ObligationView[], now: string): string | null {
  const nowMs = toEpochMs(now);
  const ahead = obligations.flatMap(({ escalation: { window, thresholds } }) =>
    window === null
      ? []
      : [...thresholds, 1]
          .map((threshold) => crossedAt(window, threshold))
          .filter((t) => t > nowMs),
  );
  return ahead.length === 0 ? null : iso(Math.min(...ahead));
}

/**
 * The thresholds worth chasing. A clock still awaiting its decision may never
 * bind (most incidents are not notifiable), so its owner is told once, at the
 * first threshold, that a decision is needed, and again only if it runs out.
 * Once the decision makes the clock binding, every threshold counts again.
 */
function chaseable(obligation: ObligationView): readonly number[] {
  const { crossed, thresholds } = obligation.escalation;
  if (!obligation.awaitingDecision) return crossed;
  const first = Math.min(...thresholds);
  return crossed.filter((threshold) => threshold === first || threshold >= 1);
}

/**
 * The obligations to chase now: one escalation each, at the highest threshold
 * crossed, when nothing as high is recorded for the same window. A tick that
 * runs late chases once, at the current level. Thresholds crossed before
 * `since`, when Clockwork started watching, are history, not news: the board
 * shows them, but nobody is chased for them.
 */
export function escalationsDue(
  evaluation: Evaluation,
  fired: FiredEscalations,
  since: string,
): Escalation[] {
  const sinceMs = toEpochMs(since);
  return evaluation.obligations.flatMap((obligation) => {
    const { window } = obligation.escalation;
    if (window === null) return [];
    const recent = chaseable(obligation).filter(
      (threshold) => crossedAt(window, threshold) >= sinceMs,
    );
    if (recent.length === 0) return [];
    // A regime may list its thresholds in any order.
    const threshold = Math.max(...recent);
    const extensionId = obligation.adjustments.extension?.id ?? null;
    const key = windowKey(obligation.key, window, extensionId);
    if ((fired.get(key) ?? 0) >= threshold) return [];
    return [{ obligation, window, extensionId, threshold, key: `${key}:${String(threshold)}` }];
  });
}
