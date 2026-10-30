import type { Board } from '../contracts/v1/board';

/** A valid board for contract tests. */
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
