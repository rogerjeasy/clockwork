import { createHash } from 'node:crypto';
import { vi } from 'vitest';
import type { EntityProfile } from '@clockwork/shared/rules';
import type { ProjectAccess } from '../ports/access';
import type { IncidentProjectRef } from '../ports/incidentCreator';
import type { CommentBody } from '../ports/comments';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../domain/rules/builtin';
import {
  createFakeIncidentCreator,
  createMemoryDrillStore,
  createRecordingDrillQueue,
} from './drillFakes';
import { createMemoryIncidentStore, createMemoryProfileStore, fixedAccess } from './fakes';
import { createMemoryCatalogueStore } from './impactFakes';
import { createEscalator } from '../services/escalation/escalator';
import { createDrillBeat } from '../services/drill/drillBeat';
import { createDrillService } from '../services/drill/drillService';
import { createDrillWatchdog } from '../services/drill/drillWatchdog';

// One drill world for the service tests: a clock the test moves, Jira, the
// stores and the queue in memory.

export const START = '2026-11-14T01:00:00.000Z';
export const COMPLIANCE: ProjectAccess = {
  roles: ['compliance'],
  source: 'mapped',
  jiraAdmin: false,
  canEditIssues: true,
};

export interface DrillWorldOptions {
  readonly profile?: EntityProfile | null;
  readonly projects?: readonly IncidentProjectRef[];
  /** Whether the caller's name can be read. */
  readonly names?: boolean;
  readonly catalogue?: boolean;
}

const PROJECTS: readonly IncidentProjectRef[] = [
  { key: 'INC', id: '10000', name: 'Incidents', issueTypeId: '10004' },
  { key: 'OPS', id: '10010', name: 'Operations', issueTypeId: '10020' },
];

export function drillWorld(initial: ProjectAccess = COMPLIANCE, options: DrillWorldOptions = {}) {
  let access = initial;
  const profile = options.profile === undefined ? DEMO_PROFILE : options.profile;
  let now = START;
  const clock = {
    now: () => now,
    set: (iso: string) => {
      now = iso;
    },
  };
  const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
  const incidents = createMemoryIncidentStore();
  const drills = createMemoryDrillStore();
  const queue = createRecordingDrillQueue();
  const profiles = createMemoryProfileStore(profile);
  const creator = createFakeIncidentCreator(options.projects ?? PROJECTS, clock.now);
  const posted: CommentBody[] = [];
  const comments = {
    addInternal: vi.fn((_id: string, body: CommentBody) => {
      posted.push(body);
      return Promise.resolve(null);
    }),
  };
  const renderer = {
    reportPdf: vi.fn(() =>
      Promise.resolve({ bytes: new Uint8Array([37, 80, 68, 70]), approximated: false }),
    ),
  };
  const catalogue = createMemoryCatalogueStore(options.catalogue === false ? null : DEMO_CATALOGUE);
  let ids = 0;
  // Jira's answer to reading an issue; a test may make it fail.
  const jiraGetIssue = vi.fn((key: string) => Promise.resolve(creator.issue(key)));
  const shared = {
    incidents,
    drills,
    profiles,
    regimes: BUILTIN_REGIMES,
    sha256,
    queue,
    now: clock.now,
  };
  const service = createDrillService({
    ...shared,
    creator,
    finder: creator.finder,
    jira: {
      getIssue: (key) => jiraGetIssue(key),
      getUsers: () =>
        Promise.resolve(
          options.names === false ? [] : [{ accountId: 'acc-maya', displayName: 'Maya Chen' }],
        ),
    },
    search: creator.search,
    access: { ...fixedAccess(access), forProject: () => Promise.resolve(access) },
    catalogue,
    renderer,
    newId: () => `drill-${String((ids += 1))}`,
  });
  const beat = createDrillBeat({
    ...shared,
    search: creator.search,
    escalator: createEscalator({ incidents, comments, regimes: BUILTIN_REGIMES, sha256 }),
  });
  const watchdog = createDrillWatchdog({
    ...shared,
    finder: creator.finder,
    jira: { getIssue: (key) => jiraGetIssue(key) },
    catalogue,
  });
  const setAccess = (next: ProjectAccess) => {
    access = next;
  };
  return {
    clock,
    incidents,
    drills,
    queue,
    creator,
    posted,
    renderer,
    service,
    beat,
    watchdog,
    setAccess,
    jiraGetIssue,
    shared,
    profiles,
  };
}

export const CALLER = { accountId: 'acc-maya' };
export const startInput = {
  scenario: 'dora-payments-outage',
  projectKey: 'INC',
  idempotencyKey: '7a0e3a8e-2f6b-4f61-9d1e-111111111111',
} as const;
