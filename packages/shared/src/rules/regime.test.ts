import { describe, expect, it } from 'vitest';
import { parseRegime, type RegimeInput } from './regime';

function dora(): RegimeInput {
  return {
    id: 'eu-dora',
    version: '2025.02',
    name: 'DORA major ICT-related incident reporting',
    short_name: 'DORA',
    jurisdiction: 'EU',
    effective_from: '2025-01-17',
    effective_to: null,
    citations: [
      {
        id: 'art19',
        ref: 'Regulation (EU) 2022/2554 Art. 19(4)',
        url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
      },
      {
        id: 'rts5',
        ref: 'CDR (EU) 2025/301 Art. 5',
        url: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
      },
    ],
    applicability: {
      all: [
        { fact: 'entity.sectorTags', op: 'anyOf', value: ['payment_institution'] },
        { fact: 'entity.jurisdictions', op: 'anyOf', value: ['EU'] },
      ],
    },
    trigger: {
      decision_kind: 'classification',
      outcomes: [
        { id: 'major', label: 'Major ICT-related incident', notifiable: true },
        { id: 'not_major', label: 'Not major', notifiable: false },
      ],
    },
    obligations: [
      {
        kind: 'initial',
        label: 'Initial notification',
        counterpart: { regulator: 'dora' },
        owner_role: 'compliance',
        approvals: ['legal'],
        due: 'earliest',
        clocks: [
          {
            id: 'from_classification',
            anchor: { event: 'decision' },
            duration: { amount: 4, unit: 'hours' },
            citation: 'rts5',
          },
          {
            id: 'from_awareness',
            anchor: { event: 'awareness' },
            duration: { amount: 24, unit: 'hours' },
            backstop: true,
            citation: 'rts5',
          },
        ],
      },
      {
        kind: 'intermediate',
        label: 'Intermediate report',
        counterpart: { regulator: 'dora' },
        owner_role: 'compliance',
        approvals: ['legal'],
        clocks: [
          {
            id: 'from_initial',
            anchor: { event: 'submission', of: 'initial' },
            duration: { amount: 72, unit: 'hours' },
            citation: 'rts5',
          },
        ],
      },
    ],
  };
}

function issuesOf(input: unknown): string[] {
  const result = parseRegime(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('parseRegime', () => {
  it('accepts a well-formed regime and fills defaults', () => {
    const result = parseRegime(dora());
    expect(result.success).toBe(true);
    if (!result.success) return;
    const [initial] = result.data.obligations;
    expect(initial?.clocks[0]?.mode).toBe('hard');
    expect(initial?.clocks[0]?.backstop).toBe(false);
    expect(result.data.escalation_thresholds).toEqual([0.5, 0.75, 0.9]);
  });

  it('accepts a named party as counterpart, such as the data subjects of GDPR Art. 34', () => {
    const regime = dora();
    const first = regime.obligations[0];
    if (first) first.counterpart = { party: 'Affected data subjects' };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('rejects unknown keys, so a typo in a rule never passes silently', () => {
    expect(issuesOf({ ...dora(), effective_form: '2025-01-17' })).not.toEqual([]);
  });

  it('rejects a fact that is not in the vocabulary', () => {
    const regime = dora();
    regime.applicability = { fact: 'entity.colour' as 'entity.country', op: 'eq', value: 'red' };
    expect(issuesOf(regime)).not.toEqual([]);
  });

  it('rejects a clock that cites an unknown citation', () => {
    const regime = dora();
    const clock = regime.obligations[0]?.clocks[0];
    if (clock) clock.citation = 'missing';
    expect(issuesOf(regime)).toContain('Unknown citation "missing"');
  });

  it('rejects duplicate citation ids', () => {
    const regime = dora();
    const [first] = regime.citations;
    if (first) regime.citations.push(first);
    expect(issuesOf(regime)).toContain('Duplicate citation "art19"');
  });

  it('accepts closed-day relief that cites a known citation', () => {
    const regime = dora();
    const first = regime.obligations[0];
    if (first) first.closed_day_relief = { until: '12:00', citation: 'rts5' };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('rejects closed-day relief that cites an unknown citation', () => {
    const regime = dora();
    const first = regime.obligations[0];
    if (first) first.closed_day_relief = { until: '12:00', citation: 'art5-4' };
    expect(issuesOf(regime)).toContain('Unknown citation "art5-4"');
  });

  it('rejects a dependency on an obligation kind the regime does not define', () => {
    const regime = dora();
    const clock = regime.obligations[1]?.clocks[0];
    if (clock) clock.anchor = { event: 'submission', of: 'preliminary' };
    expect(issuesOf(regime)).toContain('Unknown obligation kind "preliminary"');
  });

  it('rejects duplicate obligation kinds', () => {
    const regime = dora();
    const [first] = regime.obligations;
    if (first) regime.obligations.push(first);
    expect(issuesOf(regime)).toContain('Duplicate obligation kind "initial"');
  });

  it('rejects an outcome filter naming an outcome the trigger does not define', () => {
    const regime = dora();
    const first = regime.obligations[0];
    if (first) first.when = ['catastrophic'];
    expect(issuesOf(regime)).toContain('Unknown outcome "catastrophic"');
  });

  it('requires a business-day duration to name its calendar', () => {
    const regime = dora();
    const clock = regime.obligations[0]?.clocks[0];
    if (clock) clock.duration = { amount: 4, unit: 'business_days' };
    expect(issuesOf(regime)).toContain('Business-day durations need a calendar');
  });

  it('rejects a time of day on an hours duration, where it has no meaning', () => {
    const regime = dora();
    const clock = regime.obligations[0]?.clocks[0];
    if (clock) clock.due_time_of_day = '17:30';
    expect(issuesOf(regime)).toContain('A time of day applies only to day and month durations');
  });

  it('rejects a time of day that is not HH:mm', () => {
    const regime = dora();
    const clock = regime.obligations[0]?.clocks[0];
    if (clock) clock.due_time_of_day = '5:30pm';
    expect(issuesOf(regime)).not.toEqual([]);
  });

  it('rejects an effective date that is not a real date', () => {
    expect(issuesOf({ ...dora(), effective_from: '2025-02-30' })).not.toEqual([]);
  });

  it('rejects duplicate clock ids within an obligation', () => {
    const regime = dora();
    const initial = regime.obligations[0];
    const [clock] = initial?.clocks ?? [];
    if (initial && clock) initial.clocks.push(clock);
    expect(issuesOf(regime)).toContain('Duplicate clock "from_classification" in "initial"');
  });

  it('rejects an obligation anchored on its own submission', () => {
    const regime = dora();
    const clock = regime.obligations[1]?.clocks[0];
    if (clock) clock.anchor = { event: 'submission', of: 'intermediate' };
    expect(issuesOf(regime)).toContain('Obligations depend on each other in a cycle: intermediate');
  });

  it('rejects a dependency cycle between obligations', () => {
    const regime = dora();
    const clock = regime.obligations[0]?.clocks[0];
    if (clock) clock.anchor = { event: 'submission', of: 'intermediate' };
    expect(issuesOf(regime)).toContain(
      'Obligations depend on each other in a cycle: initial, intermediate',
    );
  });

  it('rejects a backstop that is not anchored on awareness', () => {
    const regime = dora();
    const clock = regime.obligations[0]?.clocks[0];
    if (clock) clock.backstop = true;
    expect(issuesOf(regime)).toContain('A backstop clock must be anchored on awareness');
  });

  it('rejects an effective period that ends before it starts', () => {
    expect(issuesOf({ ...dora(), effective_to: '2024-12-31' })).toContain(
      'effective_to is before effective_from',
    );
  });

  it('rejects escalation thresholds that are not strictly increasing', () => {
    expect(issuesOf({ ...dora(), escalation_thresholds: [0.75, 0.5] })).toContain(
      'Escalation thresholds must be strictly increasing',
    );
  });

  it('reports only the obligations inside a cycle, not those that merely lead into one', () => {
    const regime = dora();
    const [initial, intermediate] = regime.obligations;
    const final = intermediate && {
      ...intermediate,
      kind: 'final',
      clocks: intermediate.clocks.map((c) => ({
        ...c,
        anchor: { event: 'submission' as const, of: 'intermediate' },
      })),
    };
    const intermediateClock = intermediate?.clocks[0];
    if (!initial || !intermediate || !final || !intermediateClock) throw new Error('fixture');
    intermediateClock.anchor = { event: 'submission', of: 'final' };
    const firstClock = initial.clocks[0];
    if (firstClock) firstClock.anchor = { event: 'submission', of: 'intermediate' };
    regime.obligations.push(final);
    expect(issuesOf(regime)).toContain(
      'Obligations depend on each other in a cycle: intermediate, final',
    );
  });
});
