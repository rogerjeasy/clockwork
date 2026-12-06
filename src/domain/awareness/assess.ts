import type { AwarenessEffect, AwarenessSignal } from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';
import { canonicalJson, type Hasher } from '../evidence/chain';
import type { ObligationView } from '../obligations/view';
import type { AwarenessStatement } from './statement';

// F13 (ADR-44): Clockwork says where the earliest sign is and what it would do
// to every deadline. It never says when the organisation became aware; a
// person records that, and only then does a clock move.

export type AwarenessVerdict = 'consistent' | 'earlier_sign' | 'reviewed';

export interface AwarenessAssessment {
  readonly verdict: AwarenessVerdict;
  /** The earliest credible sign before awareness, or null when there is none. */
  readonly earliest: AwarenessSignal | null;
  readonly gapMinutes: number | null;
  /** The credible signs before awareness, which a recording is bound to. */
  readonly credible: readonly AwarenessSignal[];
}

/** A sign that may drive the flag: a person or a system acting, never context or the baseline. */
export function isCredible(signal: AwarenessSignal): boolean {
  return signal.strength === 'person' || signal.strength === 'system';
}

/** The credible signs strictly before `awarenessAt`, earliest first. */
export function credibleBefore(
  signals: readonly AwarenessSignal[],
  awarenessAt: string,
): AwarenessSignal[] {
  const anchor = toEpochMs(awarenessAt);
  return signals
    .filter((signal) => isCredible(signal) && toEpochMs(signal.at) < anchor)
    .sort((a, b) => toEpochMs(a.at) - toEpochMs(b.at) || a.id.localeCompare(b.id));
}

/**
 * Where the incident's awareness stands against its signs. A sign earlier than
 * awareness by less than `thresholdMinutes` is noise (a ticket raised a minute
 * after its alert). A recorded statement covers the signs it saw: only a new
 * credible sign earlier than awareness re-opens the flag.
 */
export function assessAwareness(input: {
  readonly awarenessAt: string;
  readonly signals: readonly AwarenessSignal[];
  readonly statement: AwarenessStatement | undefined;
  readonly thresholdMinutes: number;
}): AwarenessAssessment {
  const credible = credibleBefore(input.signals, input.awarenessAt);
  const anchor = toEpochMs(input.awarenessAt);
  const significant = credible.filter(
    (signal) => anchor - toEpochMs(signal.at) >= input.thresholdMinutes * 60_000,
  );
  const earliest = significant[0] ?? null;
  const gapMinutes = earliest ? Math.floor((anchor - toEpochMs(earliest.at)) / 60_000) : null;
  if (earliest === null) {
    return {
      verdict: input.statement ? 'reviewed' : 'consistent',
      earliest,
      gapMinutes,
      credible,
    };
  }
  const seen = new Set(input.statement?.seenSignalIds ?? []);
  const unseen = significant.some((signal) => !seen.has(signal.id));
  return {
    verdict: input.statement && !unseen ? 'reviewed' : 'earlier_sign',
    earliest,
    gapMinutes,
    credible,
  };
}

/** What binds a recording to the signs the person saw: the credible signs before awareness. */
export function signalsHash(credible: readonly AwarenessSignal[], sha256: Hasher): string {
  const basis = credible
    .map(({ id, kind, at }) => ({ id, kind, at }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return sha256(canonicalJson(basis));
}

function titleOf(obligation: ObligationView): string {
  return `${obligation.regime.shortName} · ${obligation.label}`;
}

/**
 * The obligations whose deadline or state would change if awareness moved:
 * the board as it stands against the board evaluated at the other awareness.
 */
export function awarenessEffects(
  before: readonly ObligationView[],
  after: readonly ObligationView[],
): AwarenessEffect[] {
  const afterByKey = new Map(after.map((obligation) => [obligation.key, obligation]));
  const effects: AwarenessEffect[] = [];
  for (const current of before) {
    const moved = afterByKey.get(current.key);
    if (!moved) continue;
    if (moved.dueAt === current.dueAt && moved.state === current.state) continue;
    effects.push({
      obligationKey: current.key,
      title: titleOf(current),
      dueBefore: current.dueAt,
      dueAfter: moved.dueAt,
      stateBefore: current.state,
      stateAfter: moved.state,
    });
  }
  const dueMs = (effect: AwarenessEffect) =>
    effect.dueAfter === null ? Infinity : toEpochMs(effect.dueAfter);
  return effects.sort((a, b) => dueMs(a) - dueMs(b));
}
