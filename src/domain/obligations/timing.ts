import { toEpochMs } from '@clockwork/shared/time';

/** How a clock stands against its due time. */
export type Timing = 'running' | 'due_soon' | 'overdue' | 'target' | 'target_passed';

// DESIGN.md §2: "Due soon" below 25 % of the duration left or below 2 hours.
const DUE_SOON_FRACTION = 0.25;
const DUE_SOON_MS = 2 * 60 * 60 * 1000;
/** The threshold reported once a clock is overdue. */
export const OVERDUE = 1;

interface Window {
  readonly startedAt: string;
  readonly dueAt: string;
  readonly now: string;
}

function elapsedFraction({ startedAt, dueAt, now }: Window): number {
  const start = toEpochMs(startedAt);
  return (toEpochMs(now) - start) / (toEpochMs(dueAt) - start);
}

/** The timing of a clock at `now`. Soft clocks have a target and never go overdue. */
export function timingOf(window: Window & { readonly mode: 'hard' | 'soft' }): Timing {
  const left = toEpochMs(window.dueAt) - toEpochMs(window.now);
  if (window.mode === 'soft') return left > 0 ? 'target' : 'target_passed';
  if (left <= 0) return 'overdue';
  const total = toEpochMs(window.dueAt) - toEpochMs(window.startedAt);
  return left < DUE_SOON_MS || left < total * DUE_SOON_FRACTION ? 'due_soon' : 'running';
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
