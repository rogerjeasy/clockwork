import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  fakeJira,
  fixedAccess,
  createRecordingEvents,
} from '../../testing/fakes';
import { createClockService } from './clockService';

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const NOW = '2026-11-14T02:00:00.000Z';
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance'],
  source: 'mapped',
  jiraAdmin: false,
  canEditIssues: false,
};

function service(
  options: { profile?: boolean; access?: ProjectAccess; names?: 'forbidden'; done?: boolean } = {},
) {
  const incidents = createMemoryIncidentStore();
  const clocks = createClockService({
    jira: fakeJira(
      options.done === undefined ? ISSUE : { ...ISSUE, done: options.done },
      options.names ?? [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
    ),
    incidents,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    access: fixedAccess(options.access ?? COMPLIANCE),
    regimes: BUILTIN_REGIMES,
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    grounds: () => Promise.resolve({ factsHash: '0'.repeat(64), record: null }),
    now: () => NOW,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
    newId: (() => {
      let n = 0;
      return () => `id-${String((n += 1))}`;
    })(),
  });
  return { clocks, incidents };
}

describe('getBoard without an entity profile', () => {
  it('says the profile is missing and offers the demo profile to those allowed', async () => {
    const board = await service({
      profile: false,
      access: { roles: [], source: 'none', jiraAdmin: true, canEditIssues: false },
    }).clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board).toMatchObject({
      issueKey: 'INC-412',
      generatedAt: NOW,
      awareness: { at: ISSUE.createdAt, source: 'created' },
      profile: { status: 'missing' },
      obligations: [],
      decisionsNeeded: [],
      upcoming: [],
      entities: [],
      access: { source: 'none', can: { useDemoProfile: true, recordDecision: false } },
    });
  });
});

describe('getBoard for an incident in a Done status (F11 soft guard)', () => {
  it('says how many obligations are still open, since closing it stopped no clock', async () => {
    const board = await service({ done: true }).clocks.getBoard('INC-412', 'acc-tomasz');
    // Nothing decided: the ten hard deadlines block; the three soft targets do not (ADR-40).
    expect(board.closedWithOpen).toEqual({ open: 10 });
    const soft = board.obligations.filter((o) => o.mode === 'soft');
    expect(soft).toHaveLength(3);
  });

  it('says nothing while the incident is open', async () => {
    const board = await service({ done: false }).clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board).not.toHaveProperty('closedWithOpen');
  });

  it('says nothing when nothing is owed', async () => {
    const board = await service({ done: true, profile: false }).clocks.getBoard(
      'INC-412',
      'acc-tomasz',
    );
    expect(board).not.toHaveProperty('closedWithOpen');
  });
});

describe('getBoard with the demo profile', () => {
  it('lists every obligation the engine derives, with the open decisions per regime', async () => {
    const board = await service().clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.profile).toEqual({ status: 'configured', name: 'Northwind group (demo)' });
    expect(board.obligations).toHaveLength(13);
    expect(board.entities.map((entity) => entity.id)).toEqual([
      'northwind-payments',
      'northwind-digital',
      'northwind-holdings',
    ]);
    expect(board.decisionsNeeded.map((d) => [d.regimeId, d.entityIds])).toEqual([
      ['eu-dora', ['northwind-payments']],
      ['eu-nis2', ['northwind-digital']],
      ['eu-gdpr', ['northwind-payments', 'northwind-digital']],
      ['uk-gdpr', ['northwind-payments']],
      ['us-sec-8k', ['northwind-holdings']],
    ]);
    expect(board.decisionsNeeded[0]?.outcomes.map((o) => o.id)).toEqual(['major', 'not_major']);
    expect(board.upcoming.map((u) => u.regimeId)).toEqual(['uk-fca-pra']);
  });

  it('maps the derivation and citation of each clock for "Explain this clock"', async () => {
    const board = await service().clocks.getBoard('INC-412', 'acc-tomasz');
    const initial = board.obligations.find((o) => o.key === 'northwind-payments:eu-dora:initial');
    expect(initial?.clocks.find((clock) => clock.status === 'governing')).toMatchObject({
      id: 'from_awareness',
      anchor: { event: 'awareness', at: ISSUE.createdAt },
      steps: [{ kind: 'add_hours', hours: 24 }],
      citation: { ref: 'CDR (EU) 2025/301 Art. 5(2)' },
    });
  });

  it('tells the caller what they may do, from the same policy the server enforces', async () => {
    const board = await service({
      access: { roles: ['dpo'], source: 'mapped', jiraAdmin: false, canEditIssues: false },
    }).clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.access).toEqual({
      roles: ['dpo'],
      source: 'mapped',
      decisionKinds: ['data_risk'],
      can: {
        recordDecision: true,
        pauseExtend: false,
        addManual: false,
        useDemoProfile: false,
        // The DPO drafts data-risk notices (F5 D6).
        draft: true,
        // and reads the evidence (F7 V1).
        evidence: true,
      },
    });
  });

  it('offers the Evidence tab to an Auditor, who drafts nothing (F7 V1)', async () => {
    const board = await service({
      access: { roles: ['auditor'], source: 'mapped', jiraAdmin: false, canEditIssues: false },
    }).clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.access.can).toMatchObject({ draft: false, evidence: true });
  });

  it('names the people who decided, so the board can say who confirmed', async () => {
    const { clocks } = service();
    await clocks.recordDecision('INC-412', 'acc-tomasz', {
      regimeId: 'eu-dora',
      outcome: 'major',
      entityIds: ['northwind-payments'],
      rationale: 'Critical function affected',
      idempotencyKey: '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e1f',
    });
    const board = await clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.people).toEqual([{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]);
    expect(board.decisionsNeeded.map((d) => d.regimeId)).not.toContain('eu-dora');
  });

  it('keeps the board when names cannot be read, and says so', async () => {
    const { clocks } = service({ names: 'forbidden' });
    await clocks.recordDecision('INC-412', 'acc-tomasz', {
      regimeId: 'eu-dora',
      outcome: 'major',
      entityIds: ['northwind-payments'],
      rationale: 'Critical function affected',
      idempotencyKey: '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e10',
    });
    const board = await clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board).toMatchObject({ degraded: ['people'], people: [] });
  });

  it('offers every in-force regime for a decision, decided or not, so one can be changed', async () => {
    const { clocks } = service();
    await clocks.recordDecision('INC-412', 'acc-tomasz', {
      regimeId: 'eu-dora',
      outcome: 'major',
      entityIds: ['northwind-payments'],
      rationale: 'Critical function affected',
      idempotencyKey: '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e11',
    });
    const board = await clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.decidable.map((d) => d.regimeId)).toEqual([
      'eu-dora',
      'eu-nis2',
      'eu-gdpr',
      'uk-gdpr',
      'us-sec-8k',
    ]);
    expect(board.decisionsNeeded.map((d) => d.regimeId)).not.toContain('eu-dora');
  });
});

describe('getBoard for a drill (F10, ADR-39)', () => {
  const start = {
    kind: 'drill_started' as const,
    drill: {
      id: 'drill-1',
      scenario: 'dora-payments-outage',
      compression: 60,
      startedAt: ISSUE.createdAt,
      stopsBy: '2026-11-14T02:42:00.000Z',
      entityIds: ['northwind-payments'],
      by: 'acc-tomasz',
    },
  };

  it('leaves a real incident on real time, with no drill mark', async () => {
    const board = await service().clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.generatedAt).toBe(NOW);
    expect(board.drill).toBeUndefined();
  });

  it('runs a drill’s clocks on its virtual time and marks it, for the exercised entity only', async () => {
    const { clocks, incidents } = service();
    await incidents.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: null,
      idempotencyKey: 'drill',
      requestHash: 'r',
      change: start,
      actor: 'acc-tomasz',
      at: ISSUE.createdAt,
    });
    const board = await clocks.getBoard('INC-412', 'acc-tomasz');
    // 48 real minutes at 60× is 48 virtual hours.
    expect(board.generatedAt).toBe('2026-11-16T01:12:00.000Z');
    expect(board.drill).toEqual({
      id: 'drill-1',
      scenarioTitle: 'DORA payments outage',
      startedAt: ISSUE.createdAt,
      compression: 60,
      stopsAt: '2026-11-14T02:42:00.000Z',
      ended: false,
    });
    expect(new Set(board.obligations.map((o) => o.entityId))).toEqual(
      new Set(['northwind-payments']),
    );
  });
});
