import { toEpochMs } from '@clockwork/shared/time';
import type { DrillQueuePort } from '../../ports/drillQueue';
import type { DrillStorePort } from '../../ports/drillStore';

export interface DrillWatchdogDeps {
  readonly drills: Pick<DrillStorePort, 'running'>;
  readonly queue: DrillQueuePort;
  readonly now: () => string;
}

// A running drill whose last beat is older than this lost its chain: a beat
// failed before it could schedule the next, or a delivery was lost.
const STALE_MS = 2 * 60_000;

/**
 * Restarts the beat of running drills whose chain broke (ADR-39); the
 * scheduled tick runs it. The restart claims the beat after the last one, so
 * if the old chain was only late, whichever arrives first runs and the other
 * is dropped. Returns how many it restarted.
 */
export function createDrillWatchdog(deps: DrillWatchdogDeps) {
  return {
    async restartStale(): Promise<number> {
      const realNow = toEpochMs(deps.now());
      const stale = (await deps.drills.running()).filter(
        (drill) => realNow - toEpochMs(drill.beatAt ?? drill.createdAt) > STALE_MS,
      );
      for (const drill of stale) await deps.queue.beat(drill.id, drill.beat + 1, 0);
      return stale.length;
    },
  };
}
