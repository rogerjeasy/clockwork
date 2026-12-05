import {
  SEED_OWN_DATA_MESSAGES,
  type InputOf,
  type OutputOf,
  type SeedOwnData,
  type SeedView,
} from '@clockwork/shared';
import { isDemoProfile } from '../profile/demoProfile';
import {
  beginJob,
  jobStatus,
  nextStep,
  stepFailed,
  type JobRequest,
  type SeedJob,
} from '../../domain/seed/job';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { ServiceProjectPort } from '../../ports/demoIssues';
import type { IncidentProjectRef } from '../../ports/incidentCreator';
import type { JiraPort } from '../../ports/jira';
import type { SeedJobStorePort, SeedQueuePort, StoredSeedJob } from '../../ports/seedJobs';
import type { SetupService } from '../settings/setupService';
import { peopleNamed } from '../settings/people';
import type { DemoContent, SeedDeps } from './deps';
import { isDemoCatalogue } from '../impact/demoCatalogue';

const NO_PROJECT =
  'That project is not a Jira Service Management project with an Incident work type. Reload the page and choose another.';
const BUSY = 'Someone else started or changed the demo at the same moment. Reload the page.';

export interface SeedServiceDeps {
  readonly jobs: SeedJobStorePort;
  readonly queue: SeedQueuePort;
  /** Read as the Jira admin: the projects they may load the demo into. */
  readonly incidentProjects: () => Promise<readonly IncidentProjectRef[]>;
  readonly profiles: SeedDeps['profiles'];
  readonly catalogue: SeedDeps['catalogue'];
  readonly demo: Pick<DemoContent, 'profile' | 'catalogue'>;
  readonly jira: Pick<JiraPort, 'getUsers'>;
  readonly serviceProjects: ServiceProjectPort;
  readonly setup: SetupService;
  readonly now: () => string;
}

export interface SeedService {
  get(): Promise<SeedView>;
  start(accountId: string, input: InputOf<'v1.seed.start'>): Promise<SeedView>;
  remove(accountId: string, input: InputOf<'v1.seed.remove'>): Promise<SeedView>;
  createIncidentProject(
    accountId: string,
    input: InputOf<'v1.setup.createIncidentProject'>,
  ): Promise<OutputOf<'v1.setup.createIncidentProject'>>;
}

/** The Northwind demo on the Setup page (F12, ADR-38): starting, removing and following its job. */
export function createSeedService(deps: SeedServiceDeps): SeedService {
  /** The site's own data the demo would mix with, if any: the demo goes only where there is none. */
  async function ownData(): Promise<SeedOwnData | null> {
    const [profile, catalogue] = await Promise.all([deps.profiles.current(), deps.catalogue.get()]);
    if (profile !== null && !isDemoProfile(profile.doc, deps.demo.profile)) return 'profile';
    if (!isDemoCatalogue(catalogue?.catalogue ?? null, deps.demo.catalogue)) return 'catalogue';
    return null;
  }

  async function view(stored: StoredSeedJob | null): Promise<SeedView> {
    const now = deps.now();
    const job = stored?.job ?? null;
    // Said before anyone starts the demo, so the page never offers a start the server refuses.
    const [people, own] = await Promise.all([
      peopleNamed(deps.jira, [job?.requestedBy ?? null]),
      ownData(),
    ]);
    return {
      generatedAt: now,
      status: jobStatus(job, now),
      operation: job?.operation ?? null,
      requestedBy: job?.requestedBy ?? null,
      requestedAt: job?.requestedAt ?? null,
      finishedAt: job?.finishedAt ?? null,
      project: job?.project ? { key: job.project.key, name: job.project.name } : null,
      steps: job ? [...job.steps] : [],
      incidents: job
        ? job.created.incidents.map(({ role, key, id, present }) => ({ role, key, id, present }))
        : [],
      people,
      ...(own !== null && { ownData: own }),
    };
  }

  async function refuseOwnData() {
    const own = await ownData();
    if (own !== null) throw new ValidationError(SEED_OWN_DATA_MESSAGES[own]);
  }

  /** Saves a new job and queues its first step; a queue that refuses fails the step, to resume at once. */
  async function begin(request: JobRequest): Promise<SeedView> {
    const stored = await deps.jobs.current();
    const begun = beginJob(stored?.job ?? null, request, deps.now());
    if (begun.kind !== 'started') return view(stored);
    if ((await deps.jobs.save(begun.job, stored?.version ?? 0)) === 'conflict') {
      throw new UpstreamUnavailable(BUSY, { retryable: false });
    }
    const version = (stored?.version ?? 0) + 1;
    const first = nextStep(begun.job);
    if (first !== null) {
      try {
        await deps.queue.step(begun.job.runId, first);
      } catch {
        const failed: SeedJob = stepFailed(begun.job, first, deps.now());
        await deps.jobs.save(failed, version);
        return view({ job: failed, version: version + 1 });
      }
    }
    return view(await deps.jobs.current());
  }

  return {
    async get() {
      return view(await deps.jobs.current());
    },

    async start(accountId, input) {
      const repeat = await deps.jobs.current();
      if (repeat?.job.runId === input.idempotencyKey) return view(repeat);
      const project = (await deps.incidentProjects()).find((p) => p.key === input.projectKey);
      if (!project) throw new ValidationError(NO_PROJECT);
      await refuseOwnData();
      return begin({ runId: input.idempotencyKey, operation: 'seed', by: accountId, project });
    },

    async remove(accountId, input) {
      return begin({
        runId: input.idempotencyKey,
        operation: 'remove',
        by: accountId,
        project: null,
      });
    },

    async createIncidentProject(accountId, input) {
      const existing = (await deps.incidentProjects()).find((p) => p.key === input.key);
      // A retry after Jira created it answers with the page as it now stands.
      if (!existing) {
        await deps.serviceProjects.createItsmProject({
          key: input.key,
          name: input.name,
          leadAccountId: accountId,
        });
      }
      return deps.setup.get();
    },
  };
}
