import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { EnteredFact } from '../../domain/classify/facts';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { ProjectAccess } from '../../ports/access';
import type { TrackedIncident } from '../../ports/jira';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { fakeHistory } from '../../testing/portfolioFixtures';
import { createRecurringService } from './recurringService';

const NOW = '2026-11-14T01:44:00.000Z';
const P = 'northwind-payments';
const ACCESS: ProjectAccess = { roles: [], source: 'none', jiraAdmin: false, canEditIssues: true };

const tracked = (
  id: string,
  key: string,
  createdAt: string,
  labels: string[] = [],
): TrackedIncident => ({
  id,
  key,
  projectKey: 'INC',
  createdAt,
  summary: key,
  projectName: 'Incidents',
  assignee: null,
  labels,
});
const CURRENT = tracked('10042', 'INC-412', '2026-11-14T01:12:00.000Z');
const EARLIER = tracked('10031', 'INC-301', '2026-09-02T08:00:00.000Z');

const rootCause = (value: string, at = '2026-09-03T08:00:00.000Z'): RecordChange => ({
  kind: 'fact',
  fact: {
    path: 'incident.apparentRootCause',
    entityId: null,
    entry: { kind: 'value', value },
    note: null,
    by: 'acc-tomasz',
    at,
  } satisfies EnteredFact,
});
const entered = (
  path: EnteredFact['path'],
  entityId: string | null,
  value: number | boolean,
): RecordChange => ({
  kind: 'fact',
  fact: { path, entityId, entry: { kind: 'value', value }, note: null, by: 'acc-tomasz', at: NOW },
});
const notMajor: RecordChange = {
  kind: 'decision',
  rationale: 'Below the thresholds',
  decision: {
    id: 'd-301',
    regimeId: 'eu-dora',
    entityIds: [P],
    kind: 'classification',
    outcome: 'not_major',
    decidedAt: '2026-09-02T10:00:00.000Z',
    decidedBy: 'acc-tomasz',
    basis: {
      factsHash: 'a'.repeat(64),
      awarenessAt: EARLIER.createdAt,
      regimeVersion: '2026.12',
      reviewed: true,
      facts: [
        {
          path: 'incident.criticalServicesAffected',
          entityId: P,
          value: true,
          bound: 'exact',
          source: { kind: 'unknown', forced: null },
        },
        {
          path: 'incident.clientsAffectedPercent',
          entityId: P,
          value: 5,
          bound: 'exact',
          source: { kind: 'unknown', forced: null },
        },
        {
          path: 'incident.economicImpactEur',
          entityId: P,
          value: 60_000,
          bound: 'exact',
          source: { kind: 'unknown', forced: null },
        },
      ],
      assessments: [],
    },
  },
};

function setup(
  options: {
    readonly current?: readonly RecordChange[];
    readonly earlier?: readonly RecordChange[];
    readonly incidents?: readonly TrackedIncident[];
    readonly capped?: boolean;
    readonly profile?: boolean;
  } = {},
) {
  const store = createMemoryIncidentStore();
  const push = (issue: TrackedIncident, change: RecordChange) =>
    store.applied.push({
      issueId: issue.id,
      issueKey: issue.key,
      expectedHead: null,
      idempotencyKey: `${issue.key}-${String(store.applied.length)}`,
      requestHash: 'h',
      change,
      actor: 'acc-tomasz',
      at: NOW,
    });
  for (const change of options.current ?? [
    rootCause('PRB-12 card switch failover', NOW),
    entered('incident.criticalServicesAffected', P, true),
    entered('incident.clientsAffectedPercent', P, 6),
    entered('incident.economicImpactEur', P, 50_000),
  ])
    push(CURRENT, change);
  for (const change of options.earlier ?? [notMajor, rootCause('prb-12 card switch failover')])
    push(EARLIER, change);
  const history = fakeHistory(options.incidents ?? [CURRENT, EARLIER], options.capped ?? false);
  const deps = {
    jira: fakeJira(CURRENT, []),
    incidents: store,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(ACCESS),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    history,
  };
  return { service: createRecurringService(deps), history, deps };
}

const doraOf = async (service: ReturnType<typeof setup>['service']) => {
  const view = await service.get('INC-412', 'acc-tomasz');
  const dora = view.regimes.find((regime) => regime.regimeId === 'eu-dora');
  if (!dora) throw new Error('DORA counts recurring incidents');
  return { view, dora };
};

describe('RecurringService.get (ADR-54)', () => {
  it('assesses this incident with the earlier one of the same root cause that the caller can open', async () => {
    const { service, history } = setup();
    const { view, dora } = await doraOf(service);
    expect(view).toMatchObject({ issueKey: 'INC-412', generatedAt: NOW, capped: false });
    expect(dora).toMatchObject({
      shortName: 'DORA',
      outcome: 'major',
      outcomeLabel: 'Major ICT-related incident',
      rootCause: 'PRB-12 card switch failover',
      windowStart: '2026-05-14T01:44:00.000Z',
      windowMonths: 6,
      minOccurrences: 2,
      citation: { ref: 'CDR (EU) 2024/1772 Art. 8(2) (recurring incidents)' },
    });
    const payments = dora.entities.find((entity) => entity.entityId === P);
    expect(payments).toMatchObject({
      status: 'assessed',
      occurrences: [
        { issueKey: 'INC-301', awarenessAt: EARLIER.createdAt },
        { issueKey: 'INC-412', awarenessAt: CURRENT.createdAt },
      ],
    });
    expect(payments?.facts).toContainEqual({
      path: 'incident.clientsAffectedPercent',
      entityId: P,
      value: 11,
      bound: 'exact',
    });
    expect(payments?.tests).toContainEqual({ id: 'clients', status: 'met' });
    expect(payments?.tests).toContainEqual({ id: 'economic', status: 'met' });
    expect(payments?.verdict).toBe('met');
    // Searched as the caller, over the six months.
    expect(history.asked).toEqual([['2026-05-14T01:44:00.000Z', NOW]]);
  });

  it('searches nothing until this incident’s root cause is recorded', async () => {
    const { service, history } = setup({ current: [] });
    const { dora } = await doraOf(service);
    expect(dora.rootCause).toBeNull();
    expect(dora.entities).toEqual([]);
    expect(history.asked).toEqual([]);
  });

  it('takes an earlier incident’s latest root cause, so a corrected one counts', async () => {
    const { service } = setup({
      earlier: [notMajor, rootCause('PRB-12 card switch failover'), rootCause('PRB-40 DNS', NOW)],
    });
    const { dora } = await doraOf(service);
    expect(dora.entities.find((entity) => entity.entityId === P)?.status).toBe('too_few');
  });

  it('ignores an earlier root cause someone marked unknown', async () => {
    const unknown: RecordChange = {
      kind: 'fact',
      fact: {
        path: 'incident.apparentRootCause',
        entityId: null,
        entry: { kind: 'unknown' },
        note: null,
        by: 'acc-tomasz',
        at: NOW,
      },
    };
    const { service } = setup({
      earlier: [notMajor, rootCause('PRB-12 card switch failover'), unknown],
    });
    const { dora } = await doraOf(service);
    expect(dora.entities.find((entity) => entity.entityId === P)?.status).toBe('too_few');
  });

  it('leaves drills out by their evidence, never by the label anyone can add (ADR-39)', async () => {
    const labelled = setup({
      incidents: [
        CURRENT,
        tracked(EARLIER.id, EARLIER.key, EARLIER.createdAt, ['clockwork-drill']),
      ],
    });
    const byLabel = await doraOf(labelled.service);
    expect(byLabel.dora.entities.find((entity) => entity.entityId === P)?.status).toBe('assessed');
    const drill: RecordChange = {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-major',
        compression: 60,
        startedAt: EARLIER.createdAt,
        stopsBy: '2026-09-02T12:00:00.000Z',
        entityIds: null,
        by: 'acc-tomasz',
      },
    };
    const recorded = setup({
      earlier: [drill, notMajor, rootCause('PRB-12 card switch failover')],
    });
    const byEvidence = await doraOf(recorded.service);
    expect(byEvidence.dora.entities.find((entity) => entity.entityId === P)?.status).toBe(
      'too_few',
    );
  });

  it('maps an incident older than the window, with nothing to count', async () => {
    const store = setup();
    const old = createRecurringService({
      ...store.deps,
      jira: fakeJira({ ...CURRENT, createdAt: '2026-04-01T08:00:00.000Z' }, []),
    });
    const { dora } = await doraOf(old);
    expect(dora.entities.find((entity) => entity.entityId === P)).toEqual({
      entityId: P,
      status: 'out_of_window',
      occurrences: [],
      facts: [],
      verdict: null,
      tests: [],
    });
  });

  it('says when the search reached its limit', async () => {
    const { service } = setup({ capped: true });
    expect((await service.get('INC-412', 'acc-tomasz')).capped).toBe(true);
  });

  it('has nothing to compare without an entity profile', async () => {
    const { service, history } = setup({ profile: false });
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.regimes).toEqual([]);
    expect(history.asked).toEqual([]);
  });
});

// The recurring views the UI tests and the preview render, produced by the
// real engine and service. Regenerate with UPDATE_UI_FIXTURES=1.
describe('UI recurring fixtures', () => {
  const FILE = fileURLToPath(
    new URL('../../../packages/ui-shared/src/testing/fixtures/recurring.json', import.meta.url),
  );
  it('match what the engine and service produce', async () => {
    const get = (options: Parameters<typeof setup>[0]) =>
      setup(options).service.get('INC-412', 'acc-tomasz');
    const fixtures = {
      /** INC-301, decided not major in September, has the same root cause: together they are major. */
      assessed: await get({}),
      /** Nothing recorded yet. */
      noRootCause: await get({ current: [] }),
      /** A root cause no other incident shares. */
      tooFew: await get({ earlier: [notMajor, rootCause('PRB-40 DNS')] }),
    };
    const generated = `${JSON.stringify(fixtures, null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
