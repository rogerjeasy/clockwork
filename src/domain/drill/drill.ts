import { virtualInstant, type DrillTimeline } from '@clockwork/shared/clock';
import type { DrillMark, ObligationState } from '@clockwork/shared';
import { drillScenarioTitle } from './scenarios';

// A drill (F10, ADR-39) is recorded on its incident's own evidence chain: the
// first event says the incident is a drill and how its time runs, the last
// that it ended. Every reader of the incident already loads the chain, so the
// time an incident runs on is a pure function of its records and the real time.

/** How a drill began: recorded once, as the first event of its incident. */
export interface DrillStart {
  readonly id: string;
  /** The scenario's id in the drill catalogue. */
  readonly scenario: string;
  readonly compression: number;
  /** The incident's Created time: where real and virtual time meet. */
  readonly startedAt: string;
  /** The real instant the drill stops at the latest, if nobody ends it before. */
  readonly stopsBy: string;
  /** The legal entities the drill exercises; null for every entity, as a real incident (ADR-12). */
  readonly entityIds: readonly string[] | null;
  readonly by: string;
}

/** Why a drill ended. */
export type DrillEndReason = 'ended' | 'completed' | 'time_limit';

/** How a drill ended. `endedAt` is real time: the virtual time stands still from then on. */
export interface DrillEnd {
  readonly drillId: string;
  readonly reason: DrillEndReason;
  readonly endedAt: string;
  /** The account that ended it, or `system` when it completed or ran out of time. */
  readonly by: string;
}

/** A drill as its incident's chain records it. */
export interface DrillRecord {
  readonly start: DrillStart;
  /** Null while it runs. */
  readonly end: DrillEnd | null;
}

/** The drill's virtual timeline: frozen at its end, or at its time limit if that came first. */
export function drillTimeline(drill: DrillRecord): DrillTimeline {
  const { startedAt, compression, stopsBy } = drill.start;
  const endedAt = drill.end?.endedAt;
  return {
    startedAt,
    compression,
    stopsAt: endedAt !== undefined && endedAt < stopsBy ? endedAt : stopsBy,
  };
}

/**
 * Whether an incident is a drill (ADR-39): its own evidence chain recorded the
 * drill's start. Only Drill Mode writes that event, and the chain is
 * tamper-evident; the `clockwork-drill` label, which anyone who can edit the
 * issue can add, is only the hint the drill code searches by.
 */
export function isDrill(records: { readonly drill?: DrillRecord | undefined }): boolean {
  return records.drill !== undefined;
}

/**
 * The instant an incident's clocks read now (ADR-39): the real time for a real
 * incident, the drill's virtual time for a drill. Every service takes its
 * `now` through this, so a real incident is untouched by Drill Mode.
 */
export function incidentNow(
  records: { readonly drill?: DrillRecord | undefined },
  realNow: string,
): string {
  return records.drill ? virtualInstant(drillTimeline(records.drill), realNow) : realNow;
}

/** True once the drill can no longer run: ended, or past its time limit. */
export function drillStopped(drill: DrillRecord, realNow: string): boolean {
  return drill.end !== null || realNow >= drill.start.stopsBy;
}

const SETTLED: ReadonlySet<ObligationState> = new Set(['submitted', 'amended', 'not_required']);

/**
 * True when every obligation the drill started is closed: filed, amended or
 * found not required. A drill that started none has nothing to complete.
 */
export function drillSettled(obligations: readonly { readonly state: ObligationState }[]): boolean {
  return obligations.length > 0 && obligations.every((o) => SETTLED.has(o.state));
}

/** How the board and the pages mark a drill and run its countdowns. */
export function drillMark(drill: DrillRecord): DrillMark {
  const { id, scenario, startedAt, compression } = drill.start;
  return {
    id,
    scenarioTitle: drillScenarioTitle(scenario),
    startedAt,
    compression,
    stopsAt: drillTimeline(drill).stopsAt,
    ended: drill.end !== null,
  };
}
