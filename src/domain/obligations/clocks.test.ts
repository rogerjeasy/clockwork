import type { Citation, RegimeObligation } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { computeClocks, type ClockInput } from './clocks';

const citations: Citation[] = [
  {
    id: 'rts5',
    ref: 'CDR (EU) 2025/301 Art. 5',
    url: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
  },
];

const clock = (id: string, overrides: Partial<RegimeObligation['clocks'][number]>) => ({
  id,
  anchor: { event: 'decision' as const },
  duration: { amount: 4, unit: 'hours' as const },
  backstop: false,
  mode: 'hard' as const,
  pausable: false,
  citation: 'rts5',
  ...overrides,
});

const initial: RegimeObligation = {
  kind: 'initial',
  label: 'Initial notification',
  counterpart: { regulator: 'dora' },
  owner_role: 'compliance',
  approvals: ['legal'],
  due: 'earliest',
  clocks: [
    clock('from_classification', { label: '4 h from classification' }),
    clock('from_awareness', {
      anchor: { event: 'awareness' },
      duration: { amount: 24, unit: 'hours' },
      backstop: true,
    }),
  ],
};

const AWARE = '2026-11-14T01:12:00.000Z';

function run(overrides: Partial<ClockInput>) {
  return computeClocks({
    obligation: initial,
    citations,
    awarenessAt: AWARE,
    decision: null,
    submissionAt: () => null,
    zone: 'Europe/Dublin',
    entityZone: 'Europe/Dublin',
    closures: [],
    now: '2026-11-14T02:00:00.000Z',
    ...overrides,
  });
}

const summary = (clocks: ReturnType<typeof run>) => clocks.map((c) => [c.id, c.status, c.dueAt]);

describe('computeClocks (CDR (EU) 2025/301 Art. 5(1)(a) and 5(2))', () => {
  it('lets the 4 h clock govern when classification comes soon after awareness', () => {
    const clocks = run({ decision: { anchorAt: '2026-11-14T01:44:00.000Z', id: 'd1' } });
    expect(summary(clocks)).toEqual([
      ['from_classification', 'governing', '2026-11-14T05:44:00.000Z'],
      ['from_awareness', 'superseded', '2026-11-15T01:12:00.000Z'],
    ]);
    expect(clocks[0]?.anchor).toEqual({
      event: 'decision',
      at: '2026-11-14T01:44:00.000Z',
      decisionId: 'd1',
    });
    expect(clocks[0]?.citation.ref).toBe('CDR (EU) 2025/301 Art. 5');
    expect(clocks.map((c) => c.label)).toEqual(['4 h from classification', null]);
  });

  it('lets the 24 h backstop govern when classification comes late within the 24 h', () => {
    const clocks = run({ decision: { anchorAt: '2026-11-14T23:30:00.000Z', id: 'd1' } });
    expect(summary(clocks)).toEqual([
      ['from_classification', 'superseded', '2026-11-15T03:30:00.000Z'],
      ['from_awareness', 'governing', '2026-11-15T01:12:00.000Z'],
    ]);
  });

  it('lapses the backstop when classification comes after it, leaving 4 h from classification', () => {
    const clocks = run({ decision: { anchorAt: '2026-11-15T03:00:00.000Z', id: 'd1' } });
    expect(summary(clocks)).toEqual([
      ['from_classification', 'governing', '2026-11-15T07:00:00.000Z'],
      ['from_awareness', 'lapsed', '2026-11-15T01:12:00.000Z'],
    ]);
  });

  it('runs the backstop provisionally before any decision', () => {
    expect(summary(run({}))).toEqual([
      ['from_classification', 'awaiting_anchor', null],
      ['from_awareness', 'governing', '2026-11-15T01:12:00.000Z'],
    ]);
  });

  it('lapses the backstop once it passes with no decision', () => {
    expect(summary(run({ now: '2026-11-15T01:12:00.000Z' }))).toEqual([
      ['from_classification', 'awaiting_anchor', null],
      ['from_awareness', 'lapsed', '2026-11-15T01:12:00.000Z'],
    ]);
  });

  it('waits for the submission a dependent clock is anchored on', () => {
    const intermediate: RegimeObligation = {
      ...initial,
      kind: 'intermediate',
      clocks: [
        clock('from_initial', {
          anchor: { event: 'submission', of: 'initial' },
          duration: { amount: 72, unit: 'hours' },
        }),
      ],
    };
    const decision = { anchorAt: '2026-11-14T01:44:00.000Z', id: 'd1' };
    expect(summary(run({ obligation: intermediate, decision }))).toEqual([
      ['from_initial', 'awaiting_anchor', null],
    ]);
    const submitted = run({
      obligation: intermediate,
      decision,
      submissionAt: (kind) => (kind === 'initial' ? '2026-11-14T02:41:00.000Z' : null),
    });
    expect(summary(submitted)).toEqual([['from_initial', 'governing', '2026-11-17T02:41:00.000Z']]);
    expect(submitted[0]?.anchor).toEqual({
      event: 'submission',
      of: 'initial',
      at: '2026-11-14T02:41:00.000Z',
    });
  });

  it('counts an annual log from the end of the year of discovery (45 CFR 164.408(c))', () => {
    const annual: RegimeObligation = {
      ...initial,
      kind: 'hhs_annual',
      clocks: [
        clock('annual', {
          anchor: { event: 'awareness' },
          duration: { amount: 60, unit: 'calendar_days' },
          count_from: 'year_end',
        }),
      ],
    };
    const [computed] = run({ obligation: annual, zone: 'America/New_York' });
    expect(computed?.dueAt).toBe('2027-03-02T04:59:59.000Z');
    expect(computed?.fromYearEnd).toBe(true);
    expect(run({})[0]?.fromYearEnd).toBe(false);
  });

  it('refuses a rule that cites a citation it does not define', () => {
    expect(() => run({ citations: [] })).toThrow('Regime cites unknown citation "rts5"');
  });
});
