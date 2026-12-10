import type { Citation, Closure, RegimeClock, RegimeObligation } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import { computeDue, type DerivationStep, type Duration } from '../time/due';

/** What a clock is anchored on, with the instant once it is known. */
export type ClockAnchor =
  | { readonly event: 'awareness'; readonly at: string }
  | { readonly event: 'decision'; readonly at: string | null; readonly decisionId: string | null }
  | { readonly event: 'submission'; readonly of: string; readonly at: string | null };

/**
 * `governing`: sets the obligation's due time. `superseded`: computed but later
 * than the governing clock. `awaiting_anchor`: its anchor has not happened yet.
 * `lapsed`: a backstop whose window closed before the decision.
 */
export type ClockStatus = 'governing' | 'superseded' | 'awaiting_anchor' | 'lapsed';

export interface ClockView {
  readonly id: string;
  readonly label: string | null;
  readonly anchor: ClockAnchor;
  readonly duration: Duration;
  readonly dueAt: string | null;
  readonly steps: readonly DerivationStep[];
  readonly status: ClockStatus;
  readonly backstop: boolean;
  readonly mode: 'hard' | 'soft';
  readonly pausable: boolean;
  /** How long a pause on an oral statement lasts at most (45 CFR 164.412(b)). */
  readonly oralPauseLimitDays: number | null;
  /** Counted from the end of the anchor's calendar year (45 CFR 164.408(c)). */
  readonly fromYearEnd: boolean;
  readonly citation: Citation;
}

export interface ClockInput {
  readonly obligation: RegimeObligation;
  readonly citations: readonly Citation[];
  readonly awarenessAt: string;
  /** The decision anchor, or null while the obligation awaits its decision. */
  readonly decision: { readonly anchorAt: string; readonly id: string } | null;
  /**
   * When the obligation of this kind (same entity and regime) was submitted,
   * if it was: its first or its latest submission.
   */
  readonly submissionAt: (kind: string, which: 'first' | 'latest') => string | null;
  /** The counterpart regulator's zone. */
  readonly zone: string;
  /** The entity's zone, for the year a year-end count starts from (164.408(c)). */
  readonly entityZone: string;
  readonly closures: readonly Closure[];
  readonly now: string;
}

function anchorOf(clock: RegimeClock, input: ClockInput): ClockAnchor {
  switch (clock.anchor.event) {
    case 'awareness':
      return { event: 'awareness', at: input.awarenessAt };
    case 'decision':
      return {
        event: 'decision',
        at: input.decision?.anchorAt ?? null,
        decisionId: input.decision?.id ?? null,
      };
    case 'submission':
      return {
        event: 'submission',
        of: clock.anchor.of,
        at: input.submissionAt(clock.anchor.of, clock.anchor.which ?? 'first'),
      };
  }
}

/** Looks up a citation of a validated regime by id. */
export function citationOf(id: string, citations: readonly Citation[]): Citation {
  const citation = citations.find((candidate) => candidate.id === id);
  // Regime validation guarantees this; reaching it means an unvalidated rule.
  if (!citation) throw new Error(`Regime cites unknown citation "${id}"`);
  return citation;
}

/**
 * A backstop clock governs only if the decision is recorded before it elapses:
 * "Where the financial entity has not classified [it] as major within 24 hours
 * ... the initial notification [is due] within four hours from the
 * classification" (CDR (EU) 2025/301 Art. 5(2)).
 */
function hasLapsed(clock: RegimeClock, dueAt: string, input: ClockInput): boolean {
  if (!clock.backstop) return false;
  const decidedOrNow = input.decision?.anchorAt ?? input.now;
  const due = toEpochMs(dueAt);
  const at = toEpochMs(decidedOrNow);
  return input.decision ? at > due : at >= due;
}

/** Computes every clock of one obligation and marks the one that governs. */
export function computeClocks(input: ClockInput): readonly ClockView[] {
  const computed = input.obligation.clocks.map((clock) => {
    const anchor = anchorOf(clock, input);
    const base = {
      id: clock.id,
      label: clock.label ?? null,
      anchor,
      duration: clock.duration,
      backstop: clock.backstop,
      mode: clock.mode,
      pausable: clock.pausable,
      oralPauseLimitDays: clock.oral_pause_limit_days ?? null,
      fromYearEnd: clock.count_from === 'year_end',
      citation: citationOf(clock.citation, input.citations),
    };
    if (anchor.at === null) {
      return { ...base, dueAt: null, steps: [], status: 'awaiting_anchor' as ClockStatus };
    }
    const { dueAt, steps } = computeDue({
      anchorAt: anchor.at,
      duration: clock.duration,
      zone: input.zone,
      dueTimeOfDay: clock.due_time_of_day,
      fromYearEnd: base.fromYearEnd,
      entityZone: input.entityZone,
      closures: input.closures,
    });
    const status: ClockStatus = hasLapsed(clock, dueAt, input) ? 'lapsed' : 'superseded';
    return { ...base, dueAt, steps, status };
  });
  // Only computed clocks are `superseded` at this point, so each has a due time.
  const governing = computed
    .filter((clock): clock is typeof clock & { dueAt: string } => clock.status === 'superseded')
    .toSorted((a, b) => toEpochMs(a.dueAt) - toEpochMs(b.dueAt))[0];
  return computed.map((clock) => (clock === governing ? { ...clock, status: 'governing' } : clock));
}

/** A governing clock always has a due time and a known anchor. */
export type GoverningClock = ClockView & {
  readonly dueAt: string;
  readonly anchor: ClockAnchor & { readonly at: string };
};

/** The clock that sets the obligation's due time, if any can run yet. */
export function governingClock(clocks: readonly ClockView[]): GoverningClock | undefined {
  return clocks.find((clock): clock is GoverningClock => clock.status === 'governing');
}
