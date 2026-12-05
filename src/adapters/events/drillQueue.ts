import { z } from 'zod';
import type { DrillQueuePort } from '../../ports/drillQueue';

// The drill queue's jobs (F10, ADR-39). Each beat schedules the next with a
// delay, so a drill's clocks are evaluated every few seconds of real time.
// Delivery is at least once; the beat number makes a repeated job a no-op.

/** Forge's longest delay for an async event. */
const MAX_DELAY_SECONDS = 900;

export const drillJobSchema = z.object({
  drillId: z.string().min(1).max(64),
  beat: z.int().positive(),
});
export type DrillJob = z.infer<typeof drillJobSchema>;

interface PushEvent {
  readonly body: DrillJob;
  readonly delayInSeconds: number;
}

export interface DrillQueueDeps {
  /** `new Queue({ key: 'drill' }).push`. */
  readonly push: (event: PushEvent) => Promise<unknown>;
}

export function createDrillQueue(deps: DrillQueueDeps): DrillQueuePort {
  return {
    async beat(drillId, beat, delaySeconds) {
      await deps.push({
        body: { drillId, beat },
        delayInSeconds: Math.min(Math.max(0, Math.round(delaySeconds)), MAX_DELAY_SECONDS),
      });
    },
  };
}
