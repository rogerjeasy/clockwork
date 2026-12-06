import {
  createdKept,
  incidentIntended,
  incidentNoted,
  nextStep,
  stepFailed,
  stepFinished,
  stepStarted,
  type SeedJob,
  type StepId,
} from '../../domain/seed/job';
import { AppError } from '../../platform/errors';
import { errorFields, type Logger } from '../../platform/logger';
import type { StoredSeedJob } from '../../ports/seedJobs';
import { StepRefused, type SeedDeps, type SeedProgress, type StepTable } from './deps';
import { INCIDENT_STEPS } from './incidentSteps';
import { REMOVE_STEP_RUNS } from './removeSteps';
import { SITE_STEPS } from './siteSteps';

/** Another delivery saved the job first: this one stops without touching it again. */
class Superseded extends Error {}

const TABLES: Readonly<Record<SeedJob['operation'], StepTable>> = {
  seed: { ...SITE_STEPS, ...INCIDENT_STEPS },
  remove: REMOVE_STEP_RUNS,
};

/** What one delivery did. */
export type StepResult = 'ran' | 'failed' | 'stale';

export interface SeedRunner {
  /** Runs one step of a job, then queues the next. */
  run(event: { readonly runId: string; readonly step: StepId }): Promise<StepResult>;
}

/**
 * Runs the demo job one step per queue delivery (F12, ADR-38). A delivery
 * for another run, or for a step that is not next, is stale and does
 * nothing, so redeliveries are harmless. An outage or rate limit is thrown
 * for the platform to deliver again; anything else fails the step, and the
 * person resumes the job from it.
 */
export function createSeedRunner(
  deps: SeedDeps,
  logger: Pick<Logger, 'warn'> = { warn: () => undefined },
): SeedRunner {
  async function save(stored: StoredSeedJob, job: SeedJob): Promise<StoredSeedJob | null> {
    const outcome = await deps.jobs.save(job, stored.version);
    return outcome === 'saved' ? { job, version: stored.version + 1 } : null;
  }

  async function fail(stored: StoredSeedJob, step: StepId, error: unknown) {
    const refused = error instanceof StepRefused ? error : null;
    // A refusal is explained on the page; anything else only says "something
    // went wrong" there, so its name and status are what finds the cause.
    if (refused === null && error !== null) {
      logger.warn('seed.step_error', {
        component: 'seed',
        step,
        outcome: 'failed',
        ...errorFields(error),
      });
    }
    const failed = stepFailed(stored.job, step, deps.now(), refused?.note, refused?.detail);
    await save(stored, failed);
  }

  return {
    async run(event) {
      const read = await deps.jobs.current();
      if (read?.job.runId !== event.runId || nextStep(read.job) !== event.step) return 'stale';
      const begun = await save(read, stepStarted(read.job, event.step, deps.now()));
      if (begun === null) return 'stale';
      const work = TABLES[begun.job.operation][event.step];
      if (!work) {
        await fail(begun, event.step, null);
        return 'failed';
      }
      let current = begun;
      const keep = async (job: SeedJob) => {
        const kept = await save(current, job);
        if (kept === null) throw new Superseded();
        current = kept;
      };
      const progress: SeedProgress = {
        intend: (intent) => keep(incidentIntended(current.job, intent, deps.now())),
        note: (incident) => keep(incidentNoted(current.job, incident, deps.now())),
        keep: (created) => keep(createdKept(current.job, created, deps.now())),
      };
      let result;
      try {
        result = await work(deps, begun.job, progress);
      } catch (error) {
        if (error instanceof Superseded) return 'stale';
        if (error instanceof AppError && error.retryable) throw error;
        await fail(current, event.step, error);
        return 'failed';
      }
      const job = stepFinished(current.job, event.step, result.outcome, deps.now(), result.created);
      const saved = await save(current, job);
      if (saved === null) return 'stale';
      const next = nextStep(saved.job);
      if (next === null) return 'ran';
      try {
        await deps.queue.step(saved.job.runId, next);
      } catch {
        // Nothing would ever deliver the next step: fail it, so the person can resume at once
        // rather than wait for the job to read as stalled.
        await save(saved, stepFailed(saved.job, next, deps.now()));
        return 'failed';
      }
      return 'ran';
    },
  };
}
