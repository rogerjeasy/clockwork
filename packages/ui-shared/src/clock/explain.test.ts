import type { BoardObligation } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { explainObligation } from './explain';

const ctx = {
  zone: 'Europe/Dublin',
  nameOf: (accountId: string) => (accountId === 'acc-tomasz' ? 'Tomasz Nowak' : accountId),
};

const base: BoardObligation = {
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
  awaitingDecision: false,
  decision: {
    id: 'd1',
    outcome: 'major',
    outcomeLabel: 'Major ICT-related incident',
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-tomasz',
  },
  missedBeforeDowngrade: null,
  state: 'running',
  timing: 'running',
  startedAt: '2026-11-14T01:44:00.000Z',
  dueAt: '2026-11-14T05:44:00.000Z',
  mode: 'hard',
  pausable: false,
  dependsOn: null,
  clocks: [
    {
      id: 'from_classification',
      label: '4 h from classification',
      anchor: { event: 'decision', at: '2026-11-14T01:44:00.000Z' },
      duration: { amount: 4, unit: 'hours' },
      dueAt: '2026-11-14T05:44:00.000Z',
      steps: [{ kind: 'add_hours', hours: 4, at: '2026-11-14T05:44:00.000Z' }],
      status: 'governing',
      backstop: false,
      mode: 'hard',
      citation: {
        ref: 'CDR (EU) 2025/301 Art. 5(1)(a)',
        url: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
      },
    },
    {
      id: 'from_awareness',
      label: '24 h from awareness',
      anchor: { event: 'awareness', at: '2026-11-14T01:12:00.000Z' },
      duration: { amount: 24, unit: 'hours' },
      dueAt: '2026-11-15T01:12:00.000Z',
      steps: [{ kind: 'add_hours', hours: 24, at: '2026-11-15T01:12:00.000Z' }],
      status: 'superseded',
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
  escalation: { thresholds: [0.5, 0.75, 0.9], crossed: [], window: null },
};

const texts = (lines: ReturnType<typeof explainObligation>) => lines.map((line) => line.text);

describe('explainObligation', () => {
  it('shows each clock, its anchor and arithmetic, which one governs, and the source', () => {
    expect(texts(explainObligation(base, ctx))).toEqual([
      '4 h from classification: sets the deadline',
      'Starts at the decision “Major ICT-related incident” by Tomasz Nowak, 2026-11-14 01:44 GMT (01:44 UTC)',
      '+ 4 h → 2026-11-14 05:44 GMT (05:44 UTC)',
      'Source: CDR (EU) 2025/301 Art. 5(1)(a) · rules v2025.02',
      '24 h from awareness: later, so it does not set the deadline',
      'Starts at awareness, 2026-11-14 01:12 GMT (01:12 UTC)',
      '+ 24 h → 2026-11-15 01:12 GMT (01:12 UTC)',
      'Source: CDR (EU) 2025/301 Art. 5(2) · rules v2025.02',
    ]);
  });

  it('starts at the time the decision states, naming when it was recorded (ADR-42)', () => {
    const paid: BoardObligation = {
      ...base,
      decision: {
        ...base.decision!,
        outcomeLabel: 'Ransomware payment made',
        occurredAt: '2026-11-13T22:00:00.000Z',
      },
      clocks: [
        {
          ...base.clocks[0]!,
          anchor: { event: 'decision', at: '2026-11-13T22:00:00.000Z' },
        },
      ],
    };
    expect(texts(explainObligation(paid, ctx))[1]).toBe(
      'Starts at 2026-11-13 22:00 GMT (22:00 UTC), the time stated in the decision “Ransomware payment made” by Tomasz Nowak, recorded 2026-11-14 01:44 GMT (01:44 UTC)',
    );
  });

  it('says a later time stated did not move the clock, and why (ADR-42)', () => {
    const restated: BoardObligation = {
      ...base,
      decision: {
        ...base.decision!,
        outcomeLabel: 'Ransomware payment made',
        occurredAt: '2026-11-13T22:00:00.000Z',
        restatedAt: '2026-11-14T00:30:00.000Z',
      },
      clocks: [
        { ...base.clocks[0]!, anchor: { event: 'decision', at: '2026-11-13T22:00:00.000Z' } },
      ],
    };
    expect(texts(explainObligation(restated, ctx)).slice(1, 3)).toEqual([
      'Starts at 2026-11-13 22:00 GMT (22:00 UTC), the earliest time stated for “Ransomware payment made”',
      'The latest decision, by Tomasz Nowak, states 2026-11-14 00:30 GMT (00:30 UTC). The clock keeps the earliest time stated: a correction to an earlier time moves it, a later time never does, so a deadline is never made later.',
    ]);
  });

  it('walks business days, naming every day skipped', () => {
    const sec: BoardObligation = {
      ...base,
      clocks: [
        {
          ...base.clocks[0]!,
          label: '4 business days from the materiality determination',
          duration: { amount: 1, unit: 'business_days', calendar: 'us-federal' },
          steps: [
            {
              kind: 'skip_closed_day',
              date: '2026-11-26',
              reason: { kind: 'holiday', name: 'Thanksgiving Day' },
            },
            { kind: 'skip_closed_day', date: '2026-11-28', reason: { kind: 'weekend' } },
            { kind: 'count_business_day', n: 1, date: '2026-11-27' },
            {
              kind: 'set_time_of_day',
              date: '2026-11-27',
              time: '17:30',
              zone: 'America/New_York',
              at: '2026-11-27T22:30:00.000Z',
            },
          ],
        },
      ],
    };
    expect(texts(explainObligation(sec, ctx)).slice(2, 6)).toEqual([
      'Thu 2026-11-26 skipped: Thanksgiving Day',
      'Sat 2026-11-28 skipped: weekend',
      'Business day 1: Fri 2026-11-27',
      'Due at 17:30 in America/New_York on Fri 2026-11-27 → 2026-11-27 22:30 GMT (22:30 UTC)',
    ]);
  });

  it('explains month arithmetic, calendar days, lapsed and waiting clocks', () => {
    const [first, second] = base.clocks;
    const mixed: BoardObligation = {
      ...base,
      decision: null,
      clocks: [
        {
          ...first!,
          label: null,
          anchor: { event: 'submission', of: 'intermediate', at: '2027-01-31T10:00:00.000Z' },
          steps: [
            {
              kind: 'add_months',
              months: 1,
              zone: 'Europe/Dublin',
              at: '2027-02-28T10:00:00.000Z',
              clamped: true,
            },
          ],
        },
        {
          ...second!,
          status: 'lapsed',
          steps: [
            {
              kind: 'add_calendar_days',
              days: 2,
              zone: 'Europe/Dublin',
              at: '2026-11-16T01:12:00.000Z',
            },
          ],
        },
        {
          ...first!,
          id: 'waiting',
          label: null,
          anchor: { event: 'decision', at: null },
          status: 'awaiting_anchor',
          steps: [],
        },
        {
          ...first!,
          id: 'dependant',
          label: null,
          anchor: { event: 'submission', of: 'early_warning', at: null },
          status: 'awaiting_anchor',
          steps: [],
        },
      ],
    };
    expect(texts(explainObligation(mixed, ctx))).toEqual(
      expect.arrayContaining([
        'Clock: sets the deadline',
        'Starts at submission of the intermediate, 2027-01-31 10:00 GMT (10:00 UTC)',
        '+ 1 month in Europe/Dublin, clamped to the month end → 2027-02-28 10:00 GMT (10:00 UTC)',
        '24 h from awareness: lapsed, because the decision came after it ran out',
        '+ 2 calendar days in Europe/Dublin → 2026-11-16 01:12 GMT (01:12 UTC)',
        'Clock: not started yet',
        'Starts when the decision is recorded',
        'Starts when the early warning is submitted',
      ]),
    );
  });

  it('adds relief, extensions, pauses and a deadline missed before a downgrade', () => {
    const adjusted: BoardObligation = {
      ...base,
      clocks: [base.clocks[0]!],
      missedBeforeDowngrade: '2026-11-14T05:44:00.000Z',
      relief: {
        latestAt: '2026-11-16T12:00:00.000Z',
        closedDays: [{ date: '2026-11-14', reason: { kind: 'weekend' } }],
        citation: {
          ref: 'CDR (EU) 2025/301 Art. 5(4)-(5)',
          url: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
        },
      },
      adjustments: {
        extension: {
          dueAt: '2026-11-20T12:00:00.000Z',
          grantedAt: '2026-11-14T03:00:00.000Z',
          grantedBy: 'CBI',
          reason: 'Regulator agreed',
        },
        pausedMs: 2 * 60 * 60 * 1000,
        activePause: null,
      },
    };
    expect(texts(explainObligation(adjusted, ctx)).slice(-4)).toEqual([
      'Extended to 2026-11-20 12:00 GMT (12:00 UTC), granted by CBI: Regulator agreed',
      'Paused for 2h 0m in total, added to the deadline',
      'A deadline on a closed day may be met by 2026-11-16 12:00 GMT (12:00 UTC) (CDR (EU) 2025/301 Art. 5(4)-(5))',
      'The deadline 2026-11-14 05:44 GMT (05:44 UTC) had passed unmet before the obligation was downgraded',
    ]);
  });
  it('counts from the end of the calendar year (45 CFR 164.408(c))', () => {
    const annual: BoardObligation = {
      ...base,
      clocks: [
        {
          ...base.clocks[0]!,
          label: '60 days after the end of the calendar year',
          anchor: { event: 'awareness', at: '2026-06-10T14:00:00.000Z' },
          fromYearEnd: true,
          steps: [
            {
              kind: 'set_time_of_day',
              date: '2026-12-31',
              time: '23:59:59',
              zone: 'America/New_York',
              at: '2027-01-01T04:59:59.000Z',
            },
            {
              kind: 'add_calendar_days',
              days: 60,
              zone: 'America/New_York',
              at: '2027-03-02T04:59:59.000Z',
            },
          ],
        },
      ],
    };
    const lines = texts(explainObligation({ ...annual, decision: null }, { ...ctx, zone: 'UTC' }));
    expect(lines.slice(2, 4)).toEqual([
      'End of the calendar year in America/New_York, Thu 2026-12-31 → 2027-01-01 04:59 UTC',
      '+ 60 calendar days in America/New_York → 2027-03-02 04:59 UTC',
    ]);
  });
});
