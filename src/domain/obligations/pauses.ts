import { addCalendarDays, toEpochMs } from '@clockwork/shared/time';
import type { Pause } from './records';

/** A pause still in effect, with the instant it ends by itself (null: only a resume ends it). */
export type ActivePause = Pause & { readonly endsAt: string | null };

export interface PauseContext {
  readonly now: string;
  /** The regulator's zone, in which an oral statement's days are counted. */
  readonly zone: string;
  /** How long an oral statement delays at most (164.412(b): 30 days); null where the rule sets none. */
  readonly oralLimitDays: number | null;
}

/** When a pause ends by itself: an oral statement's limit, or a written statement's period. */
function ownEnd(pause: Pause, ctx: PauseContext): string | null {
  if (pause.statement === 'oral' && ctx.oralLimitDays !== null) {
    return addCalendarDays(pause.pausedAt, ctx.oralLimitDays, ctx.zone);
  }
  return pause.statement === 'written' ? (pause.until ?? null) : null;
}

const earliest = (instants: readonly (string | null | undefined)[]): string | null =>
  instants
    .filter((at): at is string => typeof at === 'string')
    .toSorted((a, b) => toEpochMs(a) - toEpochMs(b))[0] ?? null;

/**
 * The time one obligation's pauses take off its clock, and the pause in
 * effect now. A pause ends when resumed, when its statement's period ends,
 * or when the next pause begins: a written statement given during an oral
 * one's 30 days replaces it (164.412(b)), and no time is counted twice.
 */
export function pauseWindows(
  pauses: readonly Pause[],
  ctx: PauseContext,
): { pausedMs: number; active: ActivePause | null } {
  const ordered = pauses.toSorted((a, b) => toEpochMs(a.pausedAt) - toEpochMs(b.pausedAt));
  const nowMs = toEpochMs(ctx.now);
  let pausedMs = 0;
  let active: ActivePause | null = null;
  ordered.forEach((pause, index) => {
    const endsAt = ownEnd(pause, ctx);
    const end = earliest([pause.resumedAt, endsAt, ordered[index + 1]?.pausedAt]);
    if (end !== null && toEpochMs(end) <= nowMs) {
      pausedMs += toEpochMs(end) - toEpochMs(pause.pausedAt);
    } else {
      active = { ...pause, endsAt };
    }
  });
  return { pausedMs, active };
}
