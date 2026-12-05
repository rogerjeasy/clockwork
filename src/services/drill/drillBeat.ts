import { drillSettled, drillStopped, incidentNow } from '../../domain/drill/drill';
import { evaluate } from '../../domain/evaluate';
import type { DrillQueuePort } from '../../ports/drillQueue';
import type { IncidentSearchPort } from '../../ports/jira';
import type { Escalator } from '../escalation/escalator';
import { BEAT_SECONDS } from './drillStart';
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

/** What one beat did, for the consumer to log. */
export type BeatOutcome = 'gone' | 'duplicate' | 'ran' | 'ended';

/**
 * The drill queue (F10, ADR-39). Each beat claims its number, escalates the
 * drill's incident at its virtual time, ends the drill when every obligation
 * is closed or its time is up, and otherwise schedules the next beat. A
 * repeated delivery finds its number claimed and does nothing.
 */
export function createDrillBeat(deps: DrillBeatDeps) {
  async function step(drill: LiveDrill, realNow: string): Promise<boolean> {
    const profile = await deps.profiles.get();
    const [incident] = await deps.search.incidentsByIds([drill.issue.id]);
    const startedAt = drill.run.startedAt;
    if (profile && incident) {
      await deps.escalator.escalate(incident, profile, startedAt, realNow, 'drill');
    }
    const loaded = await deps.incidents.load(drill.issue.id);
    const record = loaded.records.drill;
    const settled =
      record !== undefined &&
      profile !== null &&
      drillSettled(
        evaluate({
          profile,
          regimes: deps.regimes,
          incident: { awarenessAt: startedAt, ...loaded.records },
          now: incidentNow(loaded.records, realNow),
        }).obligations,
      );
    const stop = record?.end
      ? { reason: record.end.reason, endedAt: record.end.endedAt }
      : settled
        ? { reason: 'completed' as const, endedAt: realNow }
        : drillStopped(record ?? { start: startOf(drill), end: null }, realNow)
          ? { reason: 'time_limit' as const, endedAt: drill.run.stopsBy }
          : null;
    if (stop === null) return false;
    await concludeDrill(deps, drill, stop, SYSTEM_ACTOR);
    return true;
  }

  return {
    async beat(job: { readonly drillId: string; readonly beat: number }): Promise<BeatOutcome> {
      const drill = await deps.drills.get(job.drillId);
      if (!drill || !isLive(drill) || drill.status !== 'running') return 'gone';
      const realNow = deps.now();
      if (!(await deps.drills.claimBeat(drill.id, job.beat, realNow))) return 'duplicate';
      let ended = false;
      try {
        ended = await step(drill, realNow);
      } finally {
        // Scheduled even when this beat failed: the next one retries its work.
        if (!ended) await deps.queue.beat(drill.id, job.beat + 1, BEAT_SECONDS);
      }
      return ended ? 'ended' : 'ran';
    },
  };
}

export type DrillBeat = ReturnType<typeof createDrillBeat>;
