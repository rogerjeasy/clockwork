import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { WallView } from '@clockwork/shared';
import type { DecisionKind } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { IncidentProject, TrackedIncident } from '../../ports/jira';
import { createMemoryIncidentStore, createMemoryProfileStore, fakeJira } from '../../testing/fakes';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import { createWallService } from './wallService';

// The walls the pages' UI tests and the preview render, produced by the real
// service and engine. Regenerate with UPDATE_UI_FIXTURES=1 after an
// intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/walls.json', import.meta.url),
);
const NOW = '2026-11-14T04:50:00.000Z';
const PROJECT: IncidentProject = { key: 'INC', name: 'Incidents', hasIncidentTypes: true };

const incident = (
  id: string,
  key: string,
  summary: string,
  createdAt: string,
): TrackedIncident => ({
  id,
  key,
  summary,
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt,
  assignee: null,
});

// A morning across incidents: one decided and running, one overdue since
// Wednesday, one just opened and undecided, one never decided weeks ago.
const CHECKOUT = incident(
  '10412',
  'INC-412',
  'Card payments failing at checkout',
  '2026-11-14T01:12:00.000Z',
);
const LOGIN = incident(
  '10398',
  'INC-398',
  'EU login latency above 5 s',
  '2026-11-11T08:30:00.000Z',
);
const EXPORT = incident(
  '10420',
  'INC-420',
  'Nightly export wrote customer data to a public bucket',
  '2026-11-14T03:55:00.000Z',
);
const OLD = incident('10301', 'INC-301', 'Intermittent card declines', '2026-10-20T10:00:00.000Z');
const ALL = [EXPORT, CHECKOUT, LOGIN, OLD];
// A tabletop exercise started 20 real minutes ago at 60×: 20 virtual hours in (F10).
const DRILL = incident(
  '10900',
  'INC-900',
  'DRILL · Card authorisation failures, EU',
  '2026-11-14T04:30:00.000Z',
);

const KIND: Record<string, DecisionKind> = {
  'eu-dora': 'classification',
  'eu-nis2': 'classification',
  'eu-gdpr': 'data_risk',
  'uk-gdpr': 'data_risk',
  'us-sec-8k': 'materiality',
};

const decision = (
  regimeId: string,
  outcome: string,
  entityIds: string[],
  at: string,
  by = 'acc-tomasz',
): RecordChange => ({
  kind: 'decision',
  rationale: 'Assessed on the incident bridge.',
  decision: {
    id: `${regimeId}-${at}`,
    regimeId,
    entityIds,
    kind: KIND[regimeId] ?? 'classification',
    outcome,
    decidedAt: at,
    decidedBy: by,
  },
});

/** A saved version of a notice; its text does not matter to the wall. */
const saved = (
  obligationKey: string,
  regime: string,
  report: string,
  version: number,
): RecordChange => ({
  kind: 'draft',
  draft: {
    id: `${obligationKey}-v${String(version)}`,
    obligationKey,
    version,
    template: { id: regime, version: '2026.10', report },
    fields: {},
    contentHash: 'b'.repeat(64),
    savedBy: 'acc-tomasz',
    savedAt: '2026-11-14T04:00:00.000Z',
  },
});

async function wall(options: {
  readonly projectKey?: string;
  readonly found?: readonly TrackedIncident[];
  readonly profile?: boolean;
  readonly catalogue?: boolean;
  readonly project?: IncidentProject;
  readonly users?: 'forbidden';
  readonly drill?: boolean;
}): Promise<WallView> {
  const store = createMemoryIncidentStore();
  const record = async (issue: TrackedIncident, changes: readonly RecordChange[]) => {
    for (const [index, change] of changes.entries()) {
      await store.append({
        issueId: issue.id,
        issueKey: issue.key,
        expectedHead: index === 0 ? null : { seq: index, hash: `h${String(index)}` },
        idempotencyKey: `${issue.id}-${String(index)}`,
        requestHash: 'r',
        change,
        actor: 'acc-tomasz',
        at: change.kind === 'decision' ? change.decision.decidedAt : NOW,
      });
    }
  };
  await record(CHECKOUT, [
    decision('eu-dora', 'major', ['northwind-payments'], '2026-11-14T01:44:00.000Z'),
    decision('eu-nis2', 'significant', ['northwind-digital'], '2026-11-14T01:50:00.000Z'),
    decision(
      'eu-gdpr',
      'risk',
      ['northwind-payments', 'northwind-digital'],
      '2026-11-14T01:55:00.000Z',
      'acc-daniel',
    ),
    decision('uk-gdpr', 'risk', ['northwind-payments'], '2026-11-14T01:56:00.000Z'),
    decision('us-sec-8k', 'not_material', ['northwind-holdings'], '2026-11-14T02:10:00.000Z'),
    // DORA's notice saved and awaiting Legal; NIS2's early warning approved (F6.2 R6).
    saved('northwind-payments:eu-dora:initial', 'eu-dora', 'initial', 2),
    saved('northwind-digital:eu-nis2:early_warning', 'eu-nis2', 'early_warning', 1),
    {
      kind: 'draft_approved',
      approval: {
        id: 'approval-1',
        obligationKey: 'northwind-digital:eu-nis2:early_warning',
        version: 1,
        contentHash: 'b'.repeat(64),
        role: 'legal',
        by: 'acc-priya',
        at: '2026-11-14T04:20:00.000Z',
        comment: null,
      },
    },
  ]);
  // Still undecided, but its DORA notice is drafted and awaits Legal (F6.2 R6).
  await record(EXPORT, [saved('northwind-payments:eu-dora:initial', 'eu-dora', 'initial', 1)]);
  await record(LOGIN, [
    decision('eu-dora', 'major', ['northwind-payments'], '2026-11-11T09:10:00.000Z'),
    decision('eu-nis2', 'not_significant', ['northwind-digital'], '2026-11-11T09:12:00.000Z'),
    decision(
      'eu-gdpr',
      'unlikely_risk',
      ['northwind-payments', 'northwind-digital'],
      '2026-11-11T09:15:00.000Z',
      'acc-daniel',
    ),
    decision('uk-gdpr', 'unlikely_risk', ['northwind-payments'], '2026-11-11T09:16:00.000Z'),
    decision('us-sec-8k', 'not_material', ['northwind-holdings'], '2026-11-11T09:20:00.000Z'),
  ]);
  await record(DRILL, [
    {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: DRILL.createdAt,
        stopsBy: '2026-11-14T06:00:00.000Z',
        entityIds: ['northwind-payments'],
        by: 'acc-tomasz',
      },
    },
  ]);
  const found = options.found ?? (options.drill === true ? [DRILL, ...ALL] : ALL);
  const service = createWallService({
    search: {
      recentIncidents: () => Promise.resolve(found),
      incidentsByIds: () => Promise.resolve([]),
      project: () => Promise.resolve(options.project ?? PROJECT),
    },
    incidents: store,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(options.catalogue === false ? null : DEMO_CATALOGUE),
    jira: fakeJira(
      { id: '1', key: 'INC-1', projectKey: 'INC', createdAt: NOW },
      options.users ?? [
        { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
        { accountId: 'acc-daniel', displayName: 'Daniel Okafor' },
        { accountId: 'acc-priya', displayName: 'Priya Varga' },
      ],
    ),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
  });
  return service.get(options.projectKey ?? null);
}

async function generate(): Promise<Record<string, WallView>> {
  return {
    demo: await wall({}),
    project: await wall({ projectKey: 'INC' }),
    projectNotReady: await wall({
      projectKey: 'INC',
      found: [],
      catalogue: false,
      project: { ...PROJECT, hasIncidentTypes: false },
    }),
    empty: await wall({ found: [] }),
    noProfile: await wall({ profile: false }),
    namesUnavailable: await wall({ users: 'forbidden' }),
    withDrill: await wall({ drill: true }),
  };
}

describe('UI wall fixtures', () => {
  it('match what the service produces', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
