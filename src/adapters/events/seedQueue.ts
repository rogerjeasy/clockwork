import { REMOVE_STEPS, SEED_STEPS } from '@clockwork/shared';
import { z } from 'zod';
import type { SeedQueuePort } from '../../ports/seedJobs';

// The demo's steps on the `seed` queue (F12, ADR-38): one event per step, so
// no delivery runs long, and a redelivered or retried event finds its step
// done and stops. One at a time per installation, so two deliveries never
// work on the job together.

const CONCURRENCY = { key: 'seed', limit: 1 } as const;

export const seedEventSchema = z.object({
  runId: z.string().min(1).max(64),
  step: z.enum([...SEED_STEPS, ...REMOVE_STEPS]),
});
export type SeedEvent = z.infer<typeof seedEventSchema>;

interface PushEvent {
  readonly body: SeedEvent;
  readonly concurrency: { readonly key: string; readonly limit: number };
}

export interface SeedQueueDeps {
  /** `new Queue({ key: 'seed' }).push`. */
  readonly push: (event: PushEvent) => Promise<unknown>;
}

export function createSeedQueue(deps: SeedQueueDeps): SeedQueuePort {
  return {
    async step(runId, step) {
      await deps.push({ body: { runId, step }, concurrency: CONCURRENCY });
    },
  };
}
