import { toEpochMs } from '@clockwork/shared/time';
import { drillSettled, drillStopped, incidentNow } from '../../domain/drill/drill';
import { nextCrossing } from '../../domain/escalation/escalations';
import { evaluate } from '../../domain/evaluate';
import type { DrillQueuePort } from '../../ports/drillQueue';
import type { IncidentSearchPort } from '../../ports/jira';
import type { Escalator } from '../escalation/escalator';
import { BEAT_SECONDS, pushBeat } from './drillOpen';
import {
  concludeDrill,
  isLive,
  startOf,
  SYSTEM_ACTOR,
  type LedgerDeps,
  type LiveDrill,
} from './ledger';

export interface DrillBeatDeps extends LedgerDeps {
  /** Acts as the app: a drill runs on whoever is watching it or not. */
  readonly search: Pick<IncidentSearchPort, 'incidentsByIds'>;
  readonly escalator: Escalator;
  readonly queue: DrillQueuePort;
  readonly now: () => string;
}

// The beat wakes when a threshold or deadline is crossed, at most every
// BEAT_SECONDS and at least a second apart: at 720× a second is 12 minutes of
// the drill's time, so no threshold is missed by more (ADR-39).
const MIN_BEAT_SECONDS = 1;
// How long past its time limit a drill's own chain keeps trying to conclude it.
const GRACE_MS = 5 * 60_000;

/** Real seconds until the drill's clock reaches `next`, within the beat's bounds. */
function delayUntil(next: string | null, now: string, compression: number): number {
  if (next === null) return BEAT_SECONDS;
  const seconds = Math.ceil((toEpochMs(next) - toEpochMs(now)) / compression / 1000);
  return Math.min(BEAT_SECONDS, Math.max(MIN_BEAT_SECONDS, seconds));
}

/** What one beat did, for the consumer to log. */
export type BeatOutcome = 'gone' | 'duplicate' | 'ran' | 'ended';

/**
 * The drill queue (F10, ADR-39). Each beat claims its number, escalates the
 * drill's incident at its virtual time, ends the drill when every obligation
 * is closed or its time is up, and otherwise schedules the next beat. A
 * repeated delivery finds its number claimed and does nothing.
 */
export function createDrillBeat(deps: DrillBeatDeps) {
  /** Escalates, then ends the drill if it is over; otherwise says when to look next (real seconds). */
  async function step(drill: LiveDrill, realNow: string): Promise<number | null> {
    const profile = await deps.profiles.get();
    const [incident] = await deps.search.incidentsByIds([drill.issue.id]);
    const startedAt = drill.run.startedAt;
    if (profile && incident) {
      await deps.escalator.escalate(incident, profile, startedAt, realNow, 'drill');
    }
    const loaded = await deps.incidents.load(drill.issue.id);
    const record = loaded.records.drill;
    const now = incidentNow(loaded.records, realNow);
    const obligations =
      record !== undefined && profile !== null
        ? evaluate({
            profile,
            regimes: deps.regimes,
            incident: { awarenessAt: startedAt, ...loaded.records },
            now,
          }).obligations
        : [];
    const settled = drillSettled(obligations);
    const stop = record?.end
      ? { reason: record.end.reason, endedAt: record.end.endedAt }
      : settled
        ? { reason: 'completed' as const, endedAt: realNow }
        : drillStopped(record ?? { start: startOf(drill), end: null }, realNow)
          ? { reason: 'time_limit' as const, endedAt: drill.run.stopsBy }
          : null;
    if (stop === null) return delayUntil(nextCrossing(obligations, now), now, drill.compression);
    await concludeDrill(deps, drill, stop, SYSTEM_ACTOR);
    return null;
  }

  return {
    async beat(job: { readonly drillId: string; readonly beat: number }): Promise<BeatOutcome> {
      const drill = await deps.drills.get(job.drillId);
      if (!drill || !isLive(drill) || drill.status !== 'running') return 'gone';
      const realNow = deps.now();
      if (!(await deps.drills.claimBeat(drill.id, job.beat, realNow))) return 'duplicate';
      let next: number | null = BEAT_SECONDS;
      try {
        next = await step(drill, realNow);
      } finally {
        // Scheduled even when this beat failed, so the next one retries its work;
        // but not long past the time limit: a drill that will not conclude is the
        // watchdog's, which gives up after its cap.
        const overdue = toEpochMs(realNow) > toEpochMs(drill.run.stopsBy) + GRACE_MS;
        if (next !== null && !overdue) await pushBeat(deps.queue, drill.id, job.beat + 1, next);
      }
      return next === null ? 'ended' : 'ran';
    },
  };
}

export type DrillBeat = ReturnType<typeof createDrillBeat>;
