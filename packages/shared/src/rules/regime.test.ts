import { describe, expect, it } from 'vitest';
import { sampleRegime as dora } from '../testing/sampleRegime';
import { parseRegime } from './regime';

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

  it('rejects a numeric comparison on a fact that is not a number', () => {
    const regime = dora();
    regime.applicability = { fact: 'entity.country', op: 'gt', value: 3 };
    expect(issuesOf(regime)).toContain(
      'entity.country is not a number, so it cannot be compared with gt',
    );
  });

  it('rejects an equality whose value does not fit the fact', () => {
    const regime = dora();
    regime.applicability = { fact: 'incident.unauthorisedAccess', op: 'eq', value: true };
    expect(issuesOf(regime)).toContain(
      'incident.unauthorisedAccess is not a yes/no fact, so it cannot equal true',
    );
    regime.applicability = { fact: 'incident.dataEncrypted', op: 'eq', value: 'yes' };
    expect(issuesOf(regime)).toContain(
      'incident.dataEncrypted is a yes/no fact, so it cannot equal "yes"',
    );
  });

  it('rejects a membership test on a number fact', () => {
    const regime = dora();
    regime.applicability = { fact: 'entity.annualTurnoverEur', op: 'anyOf', value: ['1'] };
    expect(issuesOf(regime)).toContain(
      'entity.annualTurnoverEur is a number, so it cannot be tested with anyOf',
    );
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

  it('accepts a trigger that asks when the decided event happened (ADR-42)', () => {
    const regime = dora();
    regime.trigger.event_time = {
      label: 'When the payment was made, or when you became aware it was made',
      citation: 'art19',
    };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('rejects an event time that cites an unknown citation', () => {
    const regime = dora();
    regime.trigger.event_time = { label: 'When it happened', citation: 's27' };
    expect(issuesOf(regime)).toContain('Unknown citation "s27"');
  });

  describe('recurring incidents (DORA RTS 2024/1772 Art. 8(2), ADR-54)', () => {
    const withChecklist = () => {
      const regime = dora();
      regime.trigger.checklist = {
        tests: [
          {
            id: 'clients',
            label: 'Clients affected above 10 %',
            citation: 'art19',
            when: { fact: 'incident.clientsAffectedPercent', op: 'gt', value: 10 },
          },
        ],
        rule: { test: 'clients' },
        verdict: { met: 'major', not_met: 'not_major' },
      };
      return regime;
    };
    const recurring = {
      window_months: 6,
      min_occurrences: 2,
      outcome: 'major',
      not_for: { fact: 'entity.sectorTags', op: 'anyOf', value: ['microenterprise'] },
      citation: 'art19',
    } as const;

    it('accepts recurring incidents that count as one notifiable outcome', () => {
      const regime = withChecklist();
      regime.trigger.recurring = { ...recurring };
      expect(issuesOf(regime)).toEqual([]);
    });

    it('needs a checklist, since the incidents are assessed together against it', () => {
      const regime = dora();
      regime.trigger.recurring = { ...recurring };
      expect(issuesOf(regime)).toContain('Recurring incidents need a checklist with a rule');
    });

    it('needs a notifiable outcome the regime defines, and a known citation', () => {
      const unknown = withChecklist();
      unknown.trigger.recurring = { ...recurring, outcome: 'severe', citation: 'art8' };
      expect(issuesOf(unknown)).toEqual(
        expect.arrayContaining(['Unknown outcome "severe"', 'Unknown citation "art8"']),
      );
      const quiet = withChecklist();
      quiet.trigger.recurring = { ...recurring, outcome: 'not_major' };
      expect(issuesOf(quiet)).toContain('Recurring incidents must count as a notifiable outcome');
    });

    it('excludes entities by entity facts only', () => {
      const regime = withChecklist();
      regime.trigger.recurring = {
        ...recurring,
        not_for: { fact: 'incident.clientsAffected', op: 'gt', value: 1 },
      };
      expect(issuesOf(regime)).toContain(
        'Recurring incidents may exclude by entity facts only, not incident.clientsAffected',
      );
    });

    it('needs at least two occurrences', () => {
      const regime = withChecklist();
      regime.trigger.recurring = { ...recurring, min_occurrences: 1 };
      expect(issuesOf(regime)).not.toEqual([]);
    });
  });

  it('rejects a dependency on an obligation kind the regime does not define', () => {
    const regime = dora();
    const clock = regime.obligations[1]?.clocks[0];
    if (clock) clock.anchor = { event: 'submission', of: 'preliminary' };
    expect(issuesOf(regime)).toContain('Unknown obligation kind "preliminary"');
  });

  it('accepts a dependency on the latest submission, as an updated report moves the next clock', () => {
    const regime = dora();
    const clock = regime.obligations[1]?.clocks[0];
    if (clock) clock.anchor = { event: 'submission', of: 'initial', which: 'latest' };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('rejects a dependency that names neither the first nor the latest submission', () => {
    const regime = dora();
    const clock = regime.obligations[1]?.clocks[0];
    if (clock) clock.anchor = { event: 'submission', of: 'initial', which: 'middle' } as never;
    expect(issuesOf(regime)).not.toEqual([]);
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

// ADR-41: what the US regimes need from a rule document.
describe('parseRegime: US regime features (ADR-41)', () => {
  function firstClock(regime: ReturnType<typeof dora>) {
    const clock = regime.obligations[0]?.clocks[0];
    if (!clock) throw new Error('sample has no clock');
    return clock;
  }

  it('counts a day duration from the end of the anchor’s calendar year (45 CFR 164.408(c))', () => {
    const regime = dora();
    const clock = firstClock(regime);
    clock.duration = { amount: 60, unit: 'calendar_days' };
    clock.count_from = 'year_end';
    expect(issuesOf(regime)).toEqual([]);
  });

  it('refuses to count hours from a year end, which no law does', () => {
    const regime = dora();
    firstClock(regime).count_from = 'year_end';
    expect(issuesOf(regime)).toContain(
      'Counting from the year end applies to day and month durations',
    );
  });

  it('limits how long an oral law-enforcement statement pauses a clock (45 CFR 164.412(b))', () => {
    const regime = dora();
    const clock = firstClock(regime);
    clock.oral_pause_limit_days = 30;
    expect(issuesOf(regime)).toContain('An oral pause limit needs a pausable clock');
    clock.pausable = true;
    expect(issuesOf(regime)).toEqual([]);
  });

  it('accepts an event time that owes nothing until it is stated, such as an extortion payment (ADR-41)', () => {
    const regime = dora();
    regime.trigger.event_time = {
      label: 'When was the payment made?',
      citation: 'art19',
      owes_nothing_until_stated: true,
    };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('accepts a regime awaiting its rule-making, with no obligations', () => {
    const regime = dora();
    regime.obligations = [];
    regime.pending = {
      text: 'Takes effect with the final rule, not yet published.',
      citation: 'art19',
    };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('rejects obligations on a regime awaiting its rule-making: they could never run', () => {
    const regime = dora();
    regime.pending = { text: 'Takes effect with the final rule.', citation: 'art19' };
    expect(issuesOf(regime)).toContain('A regime awaiting its rule-making has no obligations');
  });

  it('rejects a pending note citing an unknown citation', () => {
    const regime = dora();
    regime.obligations = [];
    regime.pending = { text: 'Takes effect with the final rule.', citation: 'nowhere' };
    expect(issuesOf(regime)).toContain('Unknown citation "nowhere"');
  });

  it('scopes an obligation to the entities whose role the law names (45 CFR 164.410)', () => {
    const regime = dora();
    const first = regime.obligations[0];
    if (first) first.applies_to = { fact: 'entity.sectorTags', op: 'anyOf', value: ['emi'] };
    expect(issuesOf(regime)).toEqual([]);
  });

  it('refuses to scope an obligation by an incident fact', () => {
    const regime = dora();
    const first = regime.obligations[0];
    if (first) first.applies_to = { fact: 'incident.personalDataAffected', op: 'eq', value: true };
    expect(issuesOf(regime)).toContain(
      'Obligation "initial" may be scoped by entity facts only, not incident.personalDataAffected',
    );
  });
});
