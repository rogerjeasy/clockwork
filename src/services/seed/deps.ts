import type { DemoIncidentRole, SeedNote } from '@clockwork/shared';
import type { ImpactCatalogue } from '@clockwork/shared/impact';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import type { Hasher } from '../../domain/evidence/chain';
import type { DemoIncidentRef, SeedJob, StepId, StepOutcome } from '../../domain/seed/job';
import type { StoryIncident } from '../../domain/seed/story';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ConfluencePort } from '../../ports/confluence';
import type { DemoIssuesPort } from '../../ports/demoIssues';
import type { DirectoryPort } from '../../ports/directory';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentCreator } from '../../ports/incidentCreator';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { OrganizationsPort, ServiceDeskPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import type { RecordQueuePort } from '../../ports/recordQueue';
import type { RecordStatePort } from '../../ports/recordState';
import type { RoleMappingStorePort } from '../../ports/roleMapping';
import type { SeedJobStorePort, SeedQueuePort } from '../../ports/seedJobs';
import type { RecordSpace } from '../evidence/recordSpace';
import type { IncidentReader } from '../incident/incidentReader';

/** The Northwind demo as the seed loads it (DESIGN.md §9). */
export interface DemoContent {
  readonly profile: EntityProfile;
  readonly catalogue: ImpactCatalogue;
  readonly story: readonly StoryIncident[];
}

/**
 * What the seed consumer works with (F12, ADR-38). It has no user: every
 * port acts as the app, behind the Administer Jira check made when the job
 * was started (ARCHITECTURE.md §15).
 */
export interface SeedDeps {
  readonly jobs: SeedJobStorePort;
  readonly queue: SeedQueuePort;
  readonly profiles: ProfileStorePort;
  readonly catalogue: ImpactCataloguePort;
  readonly roleMapping: RoleMappingStorePort;
  readonly directory: Pick<DirectoryPort, 'projectRoles'>;
  readonly serviceDesk: ServiceDeskPort;
  readonly organizations: Pick<OrganizationsPort, 'all'>;
  readonly creator: IncidentCreator;
  readonly demoIssues: DemoIssuesPort;
  readonly reader: IncidentReader;
  readonly incidents: IncidentStorePort;
  readonly events: BoardEventsPort;
  readonly recordQueue: Pick<RecordQueuePort, 'incidentChanged'>;
  readonly recordSpace: Pick<RecordSpace, 'grantAccess'>;
  readonly recordState: Pick<RecordStatePort, 'incident' | 'clearIncident'>;
  readonly confluence: Pick<ConfluencePort, 'removePage'>;
  readonly demo: DemoContent;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly sha256: Hasher;
  readonly newId: () => string;
}

/** A step that cannot go on, with the reason the page shows. */
export class StepRefused extends Error {
  constructor(readonly note: SeedNote) {
    super(note);
    this.name = 'StepRefused';
  }
}

/** Saves an incident in the job the moment it exists, before the step goes on (ADR-38). */
export type KeepIncident = (incident: DemoIncidentRef) => Promise<void>;

/** One step of a job: what it did, and what it created for removing it later. */
export type StepRun = (
  deps: SeedDeps,
  job: SeedJob,
  keep: KeepIncident,
) => Promise<{
  readonly outcome: StepOutcome;
  readonly created?: Partial<SeedJob['created']>;
}>;

export type StepTable = Readonly<Partial<Record<StepId, StepRun>>>;

/**
 * The proof the app writes on an issue the demo creates (ADR-38). It binds the
 * job's secret marker to the role and the issue, so a label, a summary or a
 * property copied from a real demo issue never makes another issue the demo's.
 */
export function demoProof(
  deps: Pick<SeedDeps, 'sha256'>,
  job: SeedJob,
  role: DemoIncidentRole,
  issueId: string,
): string {
  return deps.sha256(`clockwork-demo:${job.marker}:${role}:${issueId}`);
}

/** The job's project; every step after the first needs it. */
export function projectOf(job: SeedJob) {
  if (job.project === null) throw new StepRefused('failed');
  return job.project;
}
