import { createHash } from 'node:crypto';
import { DEMO_PROPERTY, type RoleMapping } from '@clockwork/shared';
import type { ImpactCatalogue } from '@clockwork/shared/impact';
import type { EntityProfile } from '@clockwork/shared/rules';
import type { SeedJob, StepId } from '../domain/seed/job';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE, DEMO_STORY } from '../domain/rules/builtin';
import { RuleError, UpstreamUnavailable } from '../platform/errors';
import type { DemoIssueDeletion, DemoIssuesPort, DemoStamp } from '../ports/demoIssues';
import type { IncidentCreator } from '../ports/incidentCreator';
import type { JiraIssue, JiraPort } from '../ports/jira';
import type { SeedJobStorePort, SeedQueuePort, StoredSeedJob } from '../ports/seedJobs';
import type { SeedDeps } from '../services/seed/deps';
import { createIncidentReader } from '../services/incident/incidentReader';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createMemorySettingStore,
  createRecordingEvents,
  fixedAccess,
} from './fakes';
import {
  createFakeServiceDesk,
  createMemoryCatalogueStore,
  fakeOrganizations,
} from './impactFakes';
import { createMemoryRecordState } from './recordFakes';
import { createFakeDirectory } from './settingsFakes';

// A Jira site, Clockwork's stores and the seed queue in memory, for the demo
// seed's service tests (F12).

export const SEED_NOW = '2026-12-05T10:00:00.000Z';
export const APP = 'app-clockwork';
export const ADMIN = 'acc-admin';
export const INCIDENTS = { key: 'INC', id: '10000', name: 'Incidents', issueTypeId: '10004' };

interface FakeIssue {
  id: string;
  key: string;
  summary: string;
  labels: string[];
  resolvedAt: string | null;
  stamp: DemoStamp | null;
  subtasks: number;
  changedByPeople: boolean;
  /** Who created it: the app for the demo's, a person for everyone else's. */
  creator: string;
}

export interface DemoJiraOptions {
  /** Jira refuses to delete or resolve, as for an app without that permission. */
  readonly refuse?: 'delete';
  readonly unresolvable?: boolean;
  /** Jira creates the issue, stamped, then fails to set its other fields: the create throws. */
  readonly failAfterCreate?: boolean;
}

/** Jira's issues as the demo sees them: created with a stamp, found again by it, resolved, deleted. */
export function createFakeDemoJira(options: DemoJiraOptions = {}) {
  const issues = new Map<string, FakeIssue>();
  let n = 50;
  const creator: IncidentCreator = {
    incidentProjects: () => Promise.resolve([INCIDENTS]),
    create(input) {
      n += 1;
      const issue = { id: `100${String(n)}`, key: `INC-${String(n)}`, summary: input.summary };
      issues.set(issue.id, {
        ...issue,
        labels: [...input.labels],
        resolvedAt: null,
        stamp: (input.properties?.find((p) => p.key === DEMO_PROPERTY)?.value ??
          null) as DemoStamp | null,
        subtasks: 0,
        changedByPeople: false,
        creator: APP,
      });
      if (options.failAfterCreate && n === 51) {
        return Promise.reject(new UpstreamUnavailable(undefined, { retryable: false }));
      }
      return Promise.resolve({ id: issue.id, key: issue.key });
    },
  };
  /** An issue someone else made, as people make them: any label, any property. */
  function planted(fields: Partial<FakeIssue> & { summary: string }): FakeIssue {
    n += 1;
    const issue: FakeIssue = {
      id: `100${String(n)}`,
      key: `INC-${String(n)}`,
      labels: [],
      resolvedAt: null,
      stamp: null,
      subtasks: 0,
      changedByPeople: true,
      creator: 'acc-someone',
      ...fields,
    };
    issues.set(issue.id, issue);
    return issue;
  }
  const demoIssues: DemoIssuesPort = {
    findStamped: (_project, nonce) =>
      Promise.resolve(
        [...issues.values()]
          .filter((i) => i.creator === APP && i.stamp?.nonce === nonce)
          .reverse()
          .map(({ id, key }) => ({ id, key })),
      ),
    resolve(id) {
      const issue = issues.get(id);
      if (!issue || options.unresolvable) return Promise.resolve(false);
      issue.resolvedAt = SEED_NOW;
      return Promise.resolve(true);
    },
    stampOf: (id) => Promise.resolve(issues.get(id)?.stamp ?? null),
    inspect(id) {
      const issue = issues.get(id);
      if (!issue) return Promise.resolve('gone' as const);
      const { labels, stamp, subtasks, changedByPeople } = issue;
      return Promise.resolve({ labels: [...labels], stamp, subtasks, changedByPeople });
    },
    delete(id): Promise<DemoIssueDeletion> {
      const issue = issues.get(id);
      if (!issue) return Promise.resolve('gone');
      if (options.refuse === 'delete') return Promise.resolve('not_permitted');
      if (issue.subtasks > 0) return Promise.resolve('refused');
      issues.delete(id);
      return Promise.resolve('deleted');
    },
    appAccountId: () => Promise.resolve(APP),
  };
  const byKey = (key: string) => [...issues.values()].find((i) => i.key === key || i.id === key);
  const jira: JiraPort = {
    getIssue(key) {
      const issue = byKey(key);
      if (!issue) return Promise.reject(new Error(`no issue ${key}`));
      const read: JiraIssue = {
        id: issue.id,
        key: issue.key,
        summary: issue.summary,
        projectKey: 'INC',
        createdAt: SEED_NOW,
        resolvedAt: issue.resolvedAt,
      };
      return Promise.resolve(read);
    },
    getUsers: (ids) =>
      Promise.resolve(
        ids.includes(ADMIN) ? [{ accountId: ADMIN, displayName: 'Ada Admin', active: true }] : [],
      ),
  };
  return { issues, creator, demoIssues, jira, planted };
}

/** The demo job's row, written compare-and-set like the SQL store. */
export function createMemorySeedJobs(): SeedJobStorePort & { stored: () => StoredSeedJob | null } {
  let row: StoredSeedJob | null = null;
  return {
    stored: () => row,
    current: () => Promise.resolve(row && structuredClone(row)),
    save(job: SeedJob, expectedVersion: number) {
      if ((row?.version ?? 0) !== expectedVersion) return Promise.resolve('conflict' as const);
      row = { job: structuredClone(job), version: expectedVersion + 1 };
      return Promise.resolve('saved' as const);
    },
  };
}

/** The seed queue: what was pushed, in order, until taken. */
export function createRecordingSeedQueue(): SeedQueuePort & {
  readonly pushed: { runId: string; step: StepId }[];
  fails: boolean;
} {
  const pushed: { runId: string; step: StepId }[] = [];
  const queue = {
    pushed,
    fails: false,
    step(runId: string, step: StepId) {
      if (queue.fails) return Promise.reject(new Error('queue down'));
      pushed.push({ runId, step });
      return Promise.resolve();
    },
  };
  return queue;
}

export interface SeedWorldOptions extends DemoJiraOptions {
  readonly profile?: EntityProfile | null;
  readonly catalogue?: ImpactCatalogue | null;
  readonly mapping?: RoleMapping | null;
  readonly noDesk?: boolean;
  readonly forbidden?: 'desk' | 'create' | 'addToDesk' | 'delete';
  readonly confluence?: 'connected' | 'not_connected';
  readonly issueField?: 'refused' | 'missing' | 'unavailable';
}

/** Everything the seed consumer works with, in memory. */
export function createSeedWorld(options: SeedWorldOptions = {}) {
  const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
  const now = () => SEED_NOW;
  const jiraWorld = createFakeDemoJira(options);
  const profiles = createMemoryProfileStore(options.profile ?? null);
  const catalogue = createMemoryCatalogueStore(options.catalogue ?? null);
  const roleMapping = createMemorySettingStore<RoleMapping>(options.mapping ?? null);
  const incidents = createMemoryIncidentStore();
  const desk = createFakeServiceDesk({
    ...(options.noDesk && { noDesk: true }),
    ...(options.forbidden && { forbidden: options.forbidden }),
    ...(options.issueField && { issueField: options.issueField }),
  });
  const recordState = createMemoryRecordState();
  const removedPages: string[] = [];
  const granted: string[] = [];
  const queued: string[] = [];
  let ids = 0;
  const jobs = createMemorySeedJobs();
  const queue = createRecordingSeedQueue();
  const access = { roles: [], source: 'none', jiraAdmin: false, canEditIssues: false } as const;
  const deps: SeedDeps = {
    jobs,
    queue,
    profiles,
    catalogue,
    roleMapping,
    directory: createFakeDirectory(),
    serviceDesk: desk.desk,
    organizations: fakeOrganizations([{ id: '900', name: 'Already here Ltd' }]),
    creator: jiraWorld.creator,
    demoIssues: jiraWorld.demoIssues,
    reader: createIncidentReader({
      jira: jiraWorld.jira,
      incidents,
      profiles,
      catalogue,
      organizations: fakeOrganizations(),
      access: fixedAccess(access),
      regimes: BUILTIN_REGIMES,
      now,
      sha256,
    }),
    incidents,
    events: createRecordingEvents(),
    recordQueue: {
      incidentChanged: (id) => {
        queued.push(id);
        return Promise.resolve();
      },
    },
    recordSpace: {
      grantAccess: (accountId) => {
        if (options.confluence === 'not_connected') {
          return Promise.reject(new RuleError('Clockwork cannot reach Confluence.'));
        }
        granted.push(accountId);
        return Promise.resolve();
      },
    },
    recordState,
    confluence: {
      removePage: (pageId) => {
        removedPages.push(pageId);
        return Promise.resolve();
      },
    },
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE, story: DEMO_STORY },
    regimes: BUILTIN_REGIMES,
    now,
    sha256,
    newId: () => `id-${String((ids += 1))}`,
  };
  return {
    deps,
    jobs,
    queue,
    jira: jiraWorld,
    desk,
    incidents,
    roleMapping,
    catalogue,
    recordState,
    removedPages,
    granted,
    queued,
  };
}
