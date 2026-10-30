import { describe, expect, it } from 'vitest';
import { contracts } from './registry';
import type { Board } from './v1/board';

const KEY = '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e1f';

export const SAMPLE_BOARD: Board = {
  issueKey: 'INC-412',
  generatedAt: '2026-11-14T02:00:00.000Z',
  awareness: { at: '2026-11-14T01:12:00.000Z', source: 'created' },
  profile: { status: 'configured', name: 'Northwind group (demo)' },
  entities: [{ id: 'northwind-payments', name: 'Northwind Payments Ltd' }],
  people: [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
  degraded: [],
  decidable: [
    {
      regimeId: 'eu-dora',
      regimeName: 'DORA major ICT-related incident reporting',
      regimeShortName: 'DORA',
      decisionKind: 'classification',
      entityIds: ['northwind-payments'],
      outcomes: [
        { id: 'major', label: 'Major ICT-related incident', notifiable: true },
        { id: 'not_major', label: 'Not a major ICT-related incident', notifiable: false },
      ],
    },
  ],
  decisionsNeeded: [
    {
      regimeId: 'eu-dora',
      regimeName: 'DORA major ICT-related incident reporting',
      regimeShortName: 'DORA',
      decisionKind: 'classification',
      entityIds: ['northwind-payments'],
      outcomes: [
        { id: 'major', label: 'Major ICT-related incident', notifiable: true },
        { id: 'not_major', label: 'Not a major ICT-related incident', notifiable: false },
      ],
    },
  ],
  obligations: [
    {
      key: 'northwind-payments:eu-dora:initial',
      entityId: 'northwind-payments',
      regime: { id: 'eu-dora', version: '2025.02', name: 'DORA', shortName: 'DORA' },
      kind: 'initial',
      label: 'Initial notification',
      counterpart: {
        kind: 'regulator',
        name: 'Central Bank of Ireland',
        shortName: 'CBI',
        zone: 'Europe/Dublin',
      },
      ownerRole: 'compliance',
      ownerAccount: null,
      approvals: ['legal'],
      decisionKind: 'classification',
      awaitingDecision: true,
      decision: null,
      missedBeforeDowngrade: null,
      state: 'needs_decision',
      timing: 'running',
      startedAt: '2026-11-14T01:12:00.000Z',
      dueAt: '2026-11-15T01:12:00.000Z',
      mode: 'hard',
      pausable: false,
      dependsOn: null,
      clocks: [
        {
          id: 'from_awareness',
          label: '24 h from awareness',
          anchor: { event: 'awareness', at: '2026-11-14T01:12:00.000Z' },
          duration: { amount: 24, unit: 'hours' },
          dueAt: '2026-11-15T01:12:00.000Z',
          steps: [{ kind: 'add_hours', hours: 24, at: '2026-11-15T01:12:00.000Z' }],
          status: 'governing',
          backstop: true,
          mode: 'hard',
          citation: {
            ref: 'CDR (EU) 2025/301 Art. 5(2)',
            url: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
          },
        },
      ],
      source: { kind: 'rule' },
      adjustments: { extension: null, pausedMs: 0, activePause: null },
      relief: null,
      escalation: {
        thresholds: [0.5, 0.75, 0.9],
        crossed: [],
        window: {
          clockId: 'from_awareness',
          startedAt: '2026-11-14T01:12:00.000Z',
          dueAt: '2026-11-15T01:12:00.000Z',
        },
      },
    },
  ],
  upcoming: [
    {
      regimeId: 'uk-fca-pra',
      name: 'UK FCA and PRA operational incident reporting',
      shortName: 'FCA/PRA',
      effectiveFrom: '2027-03-18',
      entityIds: ['northwind-payments'],
      reason: 'not_in_force',
    },
  ],
  access: {
    roles: ['compliance', 'legal', 'dpo'],
    source: 'project_admin',
    decisionKinds: ['classification', 'materiality', 'data_risk'],
    can: { recordDecision: true, pauseExtend: true, addManual: true, useDemoProfile: false },
  },
};

describe('v1.clocks.getBoard', () => {
  const { input, output } = contracts['v1.clocks.getBoard'];

  it('takes no input; the incident comes from the Forge context', () => {
    expect(input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('accepts a board and drops fields it does not know, so additions never break readers', () => {
    const parsed = output.parse({ ...SAMPLE_BOARD, futureField: 1 });
    expect(parsed).toEqual(SAMPLE_BOARD);
  });

  it('rejects a state it does not know, which would be a breaking change', () => {
    const [obligation] = SAMPLE_BOARD.obligations;
    if (!obligation) throw new Error('sample has no obligation');
    const broken = { ...SAMPLE_BOARD, obligations: [{ ...obligation, state: 'vanished' }] };
    expect(output.safeParse(broken).success).toBe(false);
  });
});

describe('v1.decisions.record', () => {
  const { input } = contracts['v1.decisions.record'];
  const valid = {
    regimeId: 'eu-dora',
    outcome: 'major',
    entityIds: ['northwind-payments'],
    rationale: 'Critical function affected; 14 EU clients in 5 member states.',
    idempotencyKey: KEY,
  };

  it('accepts a decision for one or more entities', () => {
    expect(input.parse(valid)).toEqual(valid);
  });

  it('never takes the decision time from the client; the server records it', () => {
    expect(input.safeParse({ ...valid, decidedAt: '2026-11-14T01:44:00.000Z' }).success).toBe(
      false,
    );
  });

  it('requires an idempotency key and at least one entity', () => {
    expect(input.safeParse({ ...valid, idempotencyKey: 'x' }).success).toBe(false);
    expect(input.safeParse({ ...valid, entityIds: [] }).success).toBe(false);
  });

  it('caps the rationale', () => {
    expect(input.safeParse({ ...valid, rationale: 'x'.repeat(2001) }).success).toBe(false);
  });
});

describe('clock and obligation mutations', () => {
  it('binds pause and extend to the due time the caller saw, so stale requests are refused', () => {
    const pause = contracts['v1.clocks.pause'].input;
    expect(
      pause.safeParse({ obligationKey: 'a:b:c', reason: 'Law enforcement', idempotencyKey: KEY })
        .success,
    ).toBe(false);
    const extend = contracts['v1.clocks.extend'].input;
    expect(
      extend.parse({
        obligationKey: 'a:b:c',
        expectedDueAt: '2026-12-02T22:30:00.000Z',
        newDueAt: '2027-01-01T22:30:00.000Z',
        grantedBy: 'U.S. Attorney General',
        reason: 'Item 1.05(c) delay',
        idempotencyKey: KEY,
      }).newDueAt,
    ).toBe('2027-01-01T22:30:00.000Z');
  });

  it('adds a manual obligation with a counterpart, a due time and an optional owner', () => {
    const add = contracts['v1.obligations.addManual'].input;
    expect(
      add.safeParse({
        label: 'Notify Acme Ltd under contract C-2041',
        counterpart: 'Acme Ltd',
        dueAt: '2026-11-15T01:12:00.000Z',
        ownerAccountId: null,
        idempotencyKey: KEY,
      }).success,
    ).toBe(true);
  });

  it('loads the demo profile with nothing but an idempotency key', () => {
    expect(contracts['v1.profile.useDemo'].input.parse({ idempotencyKey: KEY })).toEqual({
      idempotencyKey: KEY,
    });
  });
});

describe('board degradation', () => {
  it('names what is unavailable instead of failing the whole board', () => {
    const { output } = contracts['v1.clocks.getBoard'];
    expect(output.parse({ ...SAMPLE_BOARD, degraded: ['people'] }).degraded).toEqual(['people']);
    expect(output.safeParse({ ...SAMPLE_BOARD, degraded: ['weather'] }).success).toBe(false);
  });
});
