import type { SeedJob, StepId } from '../domain/seed/job';

export type { SeedJob, StepId };

/** The demo job as stored, with the version a write must follow. */
export interface StoredSeedJob {
  readonly job: SeedJob;
  readonly version: number;
}

/** The one demo job of the installation (F12), written compare-and-set. */
export interface SeedJobStorePort {
  current(): Promise<StoredSeedJob | null>;
  /** `expectedVersion` 0 creates the job; `conflict` when someone else wrote first. */
  save(job: SeedJob, expectedVersion: number): Promise<'saved' | 'conflict'>;
}

/** Schedules the demo job's steps on the `seed` queue (F12), one delivery per step. */
export interface SeedQueuePort {
  step(runId: string, step: StepId): Promise<void>;
}
