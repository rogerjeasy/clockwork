import {
  REMOVE_STEPS,
  SEED_STEPS,
  type DemoIncidentRole,
  type RemoveStepId,
  type SeedNote,
  type SeedStepId,
  type SeedStepStatus,
  type SeedView,
} from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';

// The Northwind demo as a job (F12, ADR-38): loading or removing it runs as
// steps on the `seed` queue, one per delivery, each safe to run again. The job
// is one stored document; these pure functions are its only transitions.

/**
 * A step no delivery has touched for this long has stopped: the consumer runs
 * for at most 300 s, and the platform's retries back off to 15 minutes.
 */
export const STALE_AFTER_MS = 20 * 60_000;

export type SeedOperation = 'seed' | 'remove';
export type StepId = SeedStepId | RemoveStepId;

export interface StepState {
  readonly id: StepId;
  readonly status: SeedStepStatus;
  readonly note: SeedNote | null;
  readonly count: number | null;
  /**
   * What a person must fix: Jira's words when a step failed (a required field),
   * or what a step done in part left to do by hand.
   */
  readonly detail: string | null;
}

/** How a step ended. */
export interface StepOutcome {
  readonly status: 'done' | 'skipped' | 'attention';
  readonly note: SeedNote | null;
  readonly count: number | null;
  /** What is left for a person, in words, when a step is done only in part. */
  readonly detail?: string;
}

/** An incident the demo created in Jira. */
export interface DemoIncidentRef {
  readonly role: DemoIncidentRole;
  readonly id: string;
  readonly key: string;
  /** False once removing the demo deleted it. */
  readonly present: boolean;
  /** The nonce stamped on the issue when it was created: removal checks it is still there. */
  readonly nonce: string;
}

/**
 * An incident about to be created (ADR-38): saved before the create call, so
 * a step stopped between Jira creating the issue and the job noting it finds
 * the issue again by this nonce, stamped on it at creation. Every intent is
 * kept, so removal can sweep an issue that was created but never noted.
 */
export interface DemoIntent {
  readonly role: DemoIncidentRole;
  readonly nonce: string;
}

/** What the demo made, kept across runs so that removing it takes only that. */
export interface SeedCreated {
  /**
   * The names of the JSM organisations the demo is about to create, saved
   * before it creates them: what did not exist when it first looked.
   */
  readonly plannedOrganizations: readonly string[] | null;
  /** JSM organisations the demo created; ones that existed before are never listed. */
  readonly organizationIds: readonly string[];
  readonly incidents: readonly DemoIncidentRef[];
  readonly intents: readonly DemoIntent[];
  /** The catalogue version the demo saved, emptied only if nobody changed it since. */
  readonly catalogueVersion: number | null;
  /** The role-mapping version the demo saved, put back only if nobody changed it since. */
  readonly rolesVersion: number | null;
}

export const EMPTY_CREATED: SeedCreated = {
  plannedOrganizations: null,
  organizationIds: [],
  incidents: [],
  intents: [],
  catalogueVersion: null,
  rolesVersion: null,
};

/** The incident project the demo lives in. */
export interface SeedProject {
  readonly key: string;
  readonly name: string;
  readonly id: string;
  readonly issueTypeId: string;
}

export interface SeedJob {
  readonly schemaVersion: 1;
  /** The idempotency key of the request that started it. */
  readonly runId: string;
  readonly operation: SeedOperation;
  readonly requestedBy: string;
  readonly requestedAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
  readonly project: SeedProject | null;
  readonly steps: readonly StepState[];
  readonly created: SeedCreated;
}

export interface JobRequest {
  readonly runId: string;
  readonly operation: SeedOperation;
  readonly by: string;
  /** The project to load the demo into; removal uses the one it was loaded into. */
  readonly project: SeedProject | null;
}

export type BeginOutcome =
  | { readonly kind: 'started'; readonly job: SeedJob }
  /** The same request again: its job, as it stands. */
  | { readonly kind: 'repeat'; readonly job: SeedJob }
  /** Another job is under way. */
  | { readonly kind: 'busy'; readonly job: SeedJob };

export type JobStatus = SeedView['status'];

const pending = (id: StepId): StepState => ({
  id,
  status: 'pending',
  note: null,
  count: null,
  detail: null,
});
const isOpen = (step: StepState) => step.status === 'pending' || step.status === 'running';

function isStale(job: SeedJob, now: string): boolean {
  return toEpochMs(now) - toEpochMs(job.updatedAt) > STALE_AFTER_MS;
}

/** A demo whose incidents are still in Jira stays in their project, whatever a request names. */
function anchoredProject(previous: SeedJob | null): SeedProject | null {
  return previous?.created.incidents.some((i) => i.present) ? previous.project : null;
}

/** Keeps what the earlier run of the same operation, in the same project, got done. */
function resumable(previous: SeedJob, request: JobRequest, now: string): boolean {
  const status = jobStatus(previous, now);
  return (
    previous.operation === request.operation &&
    (status === 'failed' || status === 'stalled') &&
    (request.project === null ||
      request.project.key === previous.project?.key ||
      anchoredProject(previous) !== null)
  );
}

/** Starts a job, answers a repeated request, or says another job is under way. */
export function beginJob(previous: SeedJob | null, request: JobRequest, now: string): BeginOutcome {
  if (previous?.runId === request.runId) return { kind: 'repeat', job: previous };
  if (
    previous &&
    nextStep(previous) !== null &&
    previous.finishedAt === null &&
    !isStale(previous, now)
  ) {
    return { kind: 'busy', job: previous };
  }
  const ids: readonly StepId[] = request.operation === 'seed' ? SEED_STEPS : REMOVE_STEPS;
  // An incident a removal left in Jira was worked on: it is the person's now, so
  // a later load creates its own rather than continue that one's story.
  const carried =
    previous?.operation === 'remove' && request.operation === 'seed'
      ? // Its creation intent goes too, or the load would find the kept issue by its stamp.
        { ...previous, created: { ...previous.created, incidents: [], intents: [] } }
      : previous;
  const resume = previous !== null && resumable(previous, request, now);
  const steps = ids.map((id) => {
    const earlier = previous?.steps.find((step) => step.id === id);
    return resume && earlier && !isOpen(earlier) && earlier.status !== 'failed'
      ? earlier
      : pending(id);
  });
  return {
    kind: 'started',
    job: {
      schemaVersion: 1,
      runId: request.runId,
      operation: request.operation,
      requestedBy: request.by,
      requestedAt: now,
      updatedAt: now,
      finishedAt: null,
      project: anchoredProject(carried) ?? request.project ?? previous?.project ?? null,
      steps,
      created: carried?.created ?? EMPTY_CREATED,
    },
  };
}

/** The step to run next, a running one first, so a redelivery resumes it; null when finished. */
export function nextStep(job: SeedJob): StepId | null {
  if (job.steps.some((step) => step.status === 'failed')) return null;
  return job.steps.find(isOpen)?.id ?? null;
}

function update(job: SeedJob, id: StepId, change: Partial<StepState>, now: string): SeedJob {
  const steps = job.steps.map((step) => (step.id === id ? { ...step, ...change } : step));
  const next = { ...job, steps, updatedAt: now };
  return { ...next, finishedAt: nextStep(next) === null ? now : null };
}

export function stepStarted(job: SeedJob, id: StepId, now: string): SeedJob {
  return update(job, id, { status: 'running' }, now);
}

export function stepFinished(
  job: SeedJob,
  id: StepId,
  outcome: StepOutcome,
  now: string,
  created: Partial<SeedCreated> = {},
): SeedJob {
  const next = update(job, id, { ...outcome, detail: outcome.detail ?? null }, now);
  return { ...next, created: { ...job.created, ...created } };
}

/** Saves part of what the demo made while a step runs, before the step goes on. */
export function createdKept(job: SeedJob, created: Partial<SeedCreated>, now: string): SeedJob {
  return { ...job, updatedAt: now, created: { ...job.created, ...created } };
}

/** Saves the intent to create an incident, before Jira is asked to. */
export function incidentIntended(job: SeedJob, intent: DemoIntent, now: string): SeedJob {
  return createdKept(job, { intents: [...job.created.intents, intent] }, now);
}

/** Intents no noted incident carries: issues Jira may have created that the job never noted. */
export function unnotedIntents(job: SeedJob): readonly DemoIntent[] {
  const noted = new Set(job.created.incidents.map((i) => i.nonce));
  return job.created.intents.filter((intent) => !noted.has(intent.nonce));
}

/** The latest unnoted intent for a role: the one a stopped step was carrying out. */
export function openIntent(job: SeedJob, role: DemoIncidentRole): DemoIntent | null {
  return unnotedIntents(job).findLast((intent) => intent.role === role) ?? null;
}

/**
 * Notes an incident the moment the demo has created it, before its evidence is
 * written, so a step that stops later still knows the issue is the demo's.
 */
export function incidentNoted(job: SeedJob, incident: DemoIncidentRef, now: string): SeedJob {
  const others = job.created.incidents.filter((i) => i.role !== incident.role);
  return createdKept(job, { incidents: [...others, incident] }, now);
}

/** A step that failed stops the job; starting again resumes from it. The note says why, when it is known. */
export function stepFailed(
  job: SeedJob,
  id: StepId,
  now: string,
  note: SeedNote = 'failed',
  detail: string | null = null,
): SeedJob {
  return update(job, id, { status: 'failed', note, count: null, detail }, now);
}

/** Where the job stands, as the Setup page says it. */
export function jobStatus(job: SeedJob | null, now: string): JobStatus {
  if (job === null) return 'none';
  if (job.steps.some((step) => step.status === 'failed')) return 'failed';
  if (nextStep(job) !== null) {
    if (isStale(job, now)) return 'stalled';
    if (job.operation === 'remove') return 'removing';
    return job.steps.some((step) => step.status !== 'pending') ? 'running' : 'queued';
  }
  if (job.operation === 'remove') return 'removed';
  return job.steps.some((step) => step.status === 'attention') ? 'attention' : 'done';
}
