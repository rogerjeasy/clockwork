import { timingOf, type Timing, type TimingWindow } from '@clockwork/shared/clock';
import { toEpochMs } from '@clockwork/shared/time';

export { timingOf, type Timing };

/** The threshold reported once a clock is overdue. */
export const OVERDUE = 1;

type Window = Omit<TimingWindow, 'mode'>;

function elapsedFraction({ startedAt, dueAt, now }: Window): number {
  const start = toEpochMs(startedAt);
  return (toEpochMs(now) - start) / (toEpochMs(dueAt) - start);
}

/**
 * The escalation thresholds a clock has crossed at `now`, plus `OVERDUE` once
 * it is due. The tick compares these with the ones already fired, so a late or
 * repeated tick never chases an owner twice (ARCHITECTURE.md §12).
 */
export function crossedThresholds(
  window: Window & { readonly thresholds: readonly number[] },
): readonly number[] {
  const elapsed =
    toEpochMs(window.now) >= toEpochMs(window.dueAt) ? OVERDUE : elapsedFraction(window);
  const crossed = window.thresholds.filter((threshold) => elapsed >= threshold);
  return elapsed >= OVERDUE ? [...crossed, OVERDUE] : crossed;
}
