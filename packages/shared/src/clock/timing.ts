import { toEpochMs } from '../time';

// One timing rule for the engine, the tick and the browser: the UI re-derives
// timing every second from the same function, so a countdown turns amber and
// red exactly when the server would say so.

export const TIMINGS = ['running', 'due_soon', 'overdue', 'target', 'target_passed'] as const;

/** How a clock stands against its due time. */
export type Timing = (typeof TIMINGS)[number];

// DESIGN.md §2: "Due soon" below 25 % of the duration left or below 2 hours.
const DUE_SOON_FRACTION = 0.25;
const DUE_SOON_MS = 2 * 60 * 60 * 1000;

export interface TimingWindow {
  readonly startedAt: string;
  readonly dueAt: string;
  readonly now: string;
  readonly mode: 'hard' | 'soft';
}

/** The timing of a clock at `now`. Soft clocks have a target and never go overdue. */
export function timingOf(window: TimingWindow): Timing {
  const left = toEpochMs(window.dueAt) - toEpochMs(window.now);
  if (window.mode === 'soft') return left > 0 ? 'target' : 'target_passed';
  if (left <= 0) return 'overdue';
  const total = toEpochMs(window.dueAt) - toEpochMs(window.startedAt);
  return left < DUE_SOON_MS || left < total * DUE_SOON_FRACTION ? 'due_soon' : 'running';
}
