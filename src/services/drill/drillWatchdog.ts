import { toEpochMs } from '@clockwork/shared/time';
import { drillScenario } from '../../domain/drill/scenarios';
import type { StoredDrill } from '../../ports/drillStore';
import {
  knownIncident,
  pushBeat,
  setUpDrill,
  START_LEASE_MS,
  type DrillOpenDeps,
} from './drillOpen';
import { isLive } from './ledger';

// A drill whose chain or start went quiet this long is looked after: a beat
// failed before it could schedule the next, a delivery was lost, or the person
// starting it went away.
const STALE_MS = 2 * 60_000;
// The tick runs every five minutes: this is an hour of restarts, past any
// drill's time limit. A drill still not concluding is left alone and logged.
export const MAX_RESTARTS = 12;

/** What one watchdog run did, for the tick to log. */
export interface WatchdogReport {
  readonly restarted: number;
  /** Starts finished on the incident Jira had created for them. */
  readonly adopted: number;
  /** Starts closed because Jira never created their incident. */
  readonly abandoned: number;
  /** Incident keys of running drills that used up their restarts. */
  readonly exhausted: readonly string[];
  readonly failures: readonly { readonly drillId: string; readonly error: unknown }[];
}

const before = (now: string, ms: number) => new Date(toEpochMs(now) - ms).toISOString();

/**
 * Looks after drills on the scheduled tick (ADR-39): restarts the beat of a
 * running drill whose chain broke, up to `MAX_RESTARTS`, and finishes or
 * closes a start left half-way. A restart claims the beat after the last one,
 * so if the old chain was only late, whichever arrives first runs.
 */
export function createDrillWatchdog(deps: DrillOpenDeps) {
  /** Finishes a start on the incident it has, or closes it once Jira plainly has none. */
  async function finishStart(
    drill: StoredDrill,
    now: string,
  ): Promise<'adopted' | 'abandoned' | null> {
    const issue = await knownIncident(deps, drill);
    const scenario = drillScenario(drill.scenario);
    const profile = await deps.profiles.get();
    if (issue && scenario && profile) {
      await setUpDrill(deps, drill, issue, scenario, profile);
      return 'adopted';
    }
    // A start still holding its lease may yet create the incident.
    const leased = drill.beatAt !== null && drill.beatAt >= before(now, START_LEASE_MS);
    if (issue || leased) return null;
    await deps.drills.abandon(drill.id);
    return 'abandoned';
  }

  return {
    async restartStale(): Promise<WatchdogReport> {
      const now = deps.now();
      const staleBefore = before(now, STALE_MS);
      let restarted = 0;
      let adopted = 0;
      let abandoned = 0;
      const exhausted: string[] = [];
      const failures: { drillId: string; error: unknown }[] = [];
      const stale = (await deps.drills.running()).filter(
        (drill) => (drill.beatAt ?? drill.createdAt) < staleBefore,
      );
      for (const drill of stale) {
        try {
          if (await deps.drills.countRestart(drill.id, MAX_RESTARTS)) {
            await pushBeat(deps.queue, drill.id, drill.beat + 1, 0);
            restarted += 1;
          } else if (isLive(drill)) exhausted.push(drill.issue.key);
        } catch (error) {
          failures.push({ drillId: drill.id, error });
        }
      }
      for (const drill of await deps.drills.starting(staleBefore)) {
        try {
          const outcome = await finishStart(drill, now);
          if (outcome === 'adopted') adopted += 1;
          if (outcome === 'abandoned') abandoned += 1;
        } catch (error) {
          failures.push({ drillId: drill.id, error });
        }
      }
      return { restarted, adopted, abandoned, exhausted, failures };
    },
  };
}
