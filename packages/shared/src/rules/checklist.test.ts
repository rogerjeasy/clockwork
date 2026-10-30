import { describe, expect, it } from 'vitest';
import { sampleRegime } from '../testing/sampleRegime';
import type { ChecklistInput } from './checklist';
import { parseRegime } from './regime';

// A checklist in the shape of DORA RTS 2024/1772 Art. 8(1): a gate, then
// an alternative limb or two of the other thresholds.
function checklist(): ChecklistInput {
  return {
    tests: [
      {
        id: 'gate',
        label: 'Critical services affected',
        citation: 'art19',
        when: { fact: 'entity.country', op: 'eq', value: 'IE' },
      },
      {
        id: 'limb',
        label: 'Malicious access',
        citation: 'art19',
        when: { fact: 'entity.annualTurnoverEur', op: 'gt', value: 1 },
      },
      {
        id: 'a',
        label: 'Threshold A',
        citation: 'rts5',
        when: { fact: 'entity.annualTurnoverEur', op: 'gt', value: 100 },
      },
      {
        id: 'b',
        label: 'Threshold B',
        citation: 'rts5',
        when: { fact: 'entity.sectorTags', op: 'anyOf', value: ['b'] },
        applies_to: { fact: 'entity.sectorTags', op: 'anyOf', value: ['payment_institution'] },
      },
    ],
    rule: {
      all: [
        { test: 'gate' },
        { any: [{ test: 'limb' }, { at_least: 2, of: [{ test: 'a' }, { test: 'b' }] }] },
      ],
    },
    verdict: { met: 'major', not_met: 'not_major' },
    reading: 'Clockwork counts each threshold once.',
    notes: [{ text: 'Recurring incidents are assessed monthly.', citation: 'rts5' }],
  };
}

function issuesWith(change: (list: ChecklistInput) => void): string[] {
  const regime = sampleRegime();
  const list = checklist();
  change(list);
  regime.trigger.checklist = list;
  const result = parseRegime(regime);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('trigger.checklist', () => {
  it('accepts a checklist with a rule and a verdict', () => {
    expect(issuesWith(() => undefined)).toEqual([]);
  });

  it('accepts a judgement checklist: tests without a rule, some pointing to an outcome', () => {
    expect(
      issuesWith((list) => {
        delete list.rule;
        delete list.verdict;
        const [first] = list.tests;
        if (first) first.suggests = 'major';
      }),
    ).toEqual([]);
  });

  it('rejects a rule that names a test it does not have', () => {
    expect(
      issuesWith((list) => {
        list.rule = { test: 'nope' };
      }),
    ).toContain('The rule names unknown test "nope"');
  });

  it('rejects asking for more tests than it lists', () => {
    expect(
      issuesWith((list) => {
        list.rule = { at_least: 3, of: [{ test: 'a' }, { test: 'b' }] };
      }),
    ).toContain('"at_least 3" lists only 2 tests');
  });

  it('rejects a rule without a verdict, and a verdict without a rule', () => {
    expect(issuesWith((list) => delete list.verdict)).toContain(
      'A checklist with a rule needs a verdict, and one without a rule has none',
    );
    expect(issuesWith((list) => delete list.rule)).toContain(
      'A checklist with a rule needs a verdict, and one without a rule has none',
    );
  });

  it('rejects verdicts and suggestions that name outcomes the trigger does not define', () => {
    expect(
      issuesWith((list) => {
        list.verdict = { met: 'severe', not_met: 'not_major' };
        const [first] = list.tests;
        if (first) first.suggests = 'catastrophic';
      }),
    ).toEqual(['Unknown outcome "severe"', 'Unknown outcome "catastrophic"']);
  });

  it('rejects unknown citations on tests and notes', () => {
    expect(
      issuesWith((list) => {
        const [first] = list.tests;
        if (first) first.citation = 'nowhere';
        list.notes = [{ text: 'x', citation: 'elsewhere' }];
      }),
    ).toEqual(['Unknown citation "nowhere"', 'Unknown citation "elsewhere"']);
  });

  it('rejects duplicate test ids', () => {
    expect(
      issuesWith((list) => {
        const [first] = list.tests;
        if (first) list.tests.push(first);
      }),
    ).toContain('Duplicate test "gate"');
  });

  it('scopes tests by entity facts only', () => {
    expect(
      issuesWith((list) => {
        const [first] = list.tests;
        if (first) first.applies_to = { fact: 'incident.durationHours', op: 'gt', value: 1 };
      }),
    ).toContain('Test "gate" may be scoped by entity facts only, not incident.durationHours');
  });
});
