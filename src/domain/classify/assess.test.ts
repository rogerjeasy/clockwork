import type { Checklist, FactPath } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { assess, type FactInputs } from './assess';

// The shape of DORA RTS 2024/1772 Art. 8(1): a gate, then the alternative
// limb or two of the other thresholds. B applies only to payment institutions.
const CHECKLIST: Checklist = {
  tests: [
    {
      id: 'gate',
      label: 'Critical services affected',
      citation: 'rts-6',
      when: { fact: 'incident.criticalServicesAffected', op: 'eq', value: true },
    },
    {
      id: 'limb',
      label: 'Malicious access',
      citation: 'rts-9-5',
      when: { fact: 'incident.unauthorisedAccess', op: 'anyOf', value: ['confirmed'] },
    },
    {
      id: 'a',
      label: 'Two or more Member States',
      citation: 'rts-9-4',
      when: { fact: 'incident.memberStatesAffected', op: 'gte', value: 2 },
    },
    {
      id: 'b',
      label: 'Downtime over 2 hours',
      citation: 'rts-9-3',
      when: { fact: 'incident.downtimeHours', op: 'gt', value: 2 },
      applies_to: { fact: 'entity.sectorTags', op: 'anyOf', value: ['payment_institution'] },
    },
    {
      id: 'c',
      label: 'Costs above EUR 100 000',
      citation: 'rts-9-6',
      when: { fact: 'incident.economicImpactEur', op: 'gt', value: 100_000 },
    },
  ],
  rule: {
    all: [
      { test: 'gate' },
      {
        any: [{ test: 'limb' }, { at_least: 2, of: [{ test: 'a' }, { test: 'b' }, { test: 'c' }] }],
      },
    ],
  },
  verdict: { met: 'major', not_met: 'not_major' },
};

const PAYMENTS: FactInputs['entity'] = {
  'entity.sectorTags': ['payment_institution'],
  'entity.country': 'IE',
};

function run(facts: FactInputs['facts'], lowerBounds: FactPath[] = [], entity = PAYMENTS) {
  return assess(CHECKLIST, { entity, facts, lowerBounds: new Set(lowerBounds) });
}

const statuses = (result: ReturnType<typeof run>) =>
  Object.fromEntries(result.tests.map((test) => [test.id, test.status]));

describe('assess', () => {
  it('meets the rule through the gate and two thresholds, suggesting the met outcome', () => {
    const result = run({
      'incident.criticalServicesAffected': true,
      'incident.memberStatesAffected': 5,
      'incident.downtimeHours': 3,
      'incident.unauthorisedAccess': 'none',
    });
    expect(result.verdict).toBe('met');
    expect(result.suggestedOutcome).toBe('major');
    expect(result.missingFacts).toEqual([]);
  });

  it('meets it through the alternative limb alone', () => {
    const result = run({
      'incident.criticalServicesAffected': true,
      'incident.unauthorisedAccess': 'confirmed',
    });
    expect(result.verdict).toBe('met');
  });

  it('does not meet it when the gate is closed, whatever else is unknown', () => {
    const result = run({ 'incident.criticalServicesAffected': false });
    expect(result.verdict).toBe('not_met');
    expect(result.suggestedOutcome).toBe('not_major');
    expect(result.missingFacts).toEqual([]);
  });

  it('does not meet it when no two thresholds can be met any more', () => {
    const result = run({
      'incident.criticalServicesAffected': true,
      'incident.unauthorisedAccess': 'none',
      'incident.memberStatesAffected': 1,
      'incident.downtimeHours': 2,
      'incident.economicImpactEur': 5_000,
    });
    expect(result.verdict).toBe('not_met');
  });

  it('asks only for the facts that could change the verdict', () => {
    const result = run({
      'incident.criticalServicesAffected': true,
      'incident.unauthorisedAccess': 'none',
      'incident.memberStatesAffected': 5,
    });
    expect(result.verdict).toBe('unknown');
    expect(result.suggestedOutcome).toBeNull();
    expect(result.missingFacts).toEqual(['incident.downtimeHours', 'incident.economicImpactEur']);
  });

  it('treats a lower bound below the threshold as open, and asks for the full count', () => {
    const result = run(
      {
        'incident.criticalServicesAffected': true,
        'incident.unauthorisedAccess': 'none',
        'incident.memberStatesAffected': 1,
        'incident.downtimeHours': 3,
        'incident.economicImpactEur': 5_000,
      },
      ['incident.memberStatesAffected'],
    );
    expect(statuses(result)['a']).toBe('unknown');
    expect(result.verdict).toBe('unknown');
    expect(result.missingFacts).toEqual(['incident.memberStatesAffected']);
  });

  it('marks a test outside its entity scope not applicable, and counts it as not met', () => {
    const result = run(
      {
        'incident.criticalServicesAffected': true,
        'incident.unauthorisedAccess': 'none',
        'incident.memberStatesAffected': 5,
        'incident.downtimeHours': 3,
        'incident.economicImpactEur': 5_000,
      },
      [],
      { 'entity.sectorTags': ['credit_institution'] },
    );
    expect(statuses(result)['b']).toBe('not_applicable');
    expect(result.verdict).toBe('not_met');
  });

  it('asks first for the facts that settle a test on their own', () => {
    const result = assess(
      {
        ...CHECKLIST,
        tests: CHECKLIST.tests.map((test) =>
          test.id === 'a'
            ? {
                ...test,
                when: {
                  any: [
                    { fact: 'incident.memberStatesAffected', op: 'gte', value: 2 },
                    { fact: 'incident.clientsAffected', op: 'gt', value: 100_000 },
                  ],
                },
              }
            : test,
        ),
      },
      {
        entity: PAYMENTS,
        facts: { 'incident.criticalServicesAffected': true, 'incident.unauthorisedAccess': 'none' },
        lowerBounds: new Set(),
      },
    );
    expect(result.missingFacts).toEqual([
      'incident.downtimeHours',
      'incident.economicImpactEur',
      'incident.memberStatesAffected',
      'incident.clientsAffected',
    ]);
  });

  it('lists the facts each test used', () => {
    const result = run({});
    expect(result.tests.find((test) => test.id === 'a')?.facts).toEqual([
      'incident.memberStatesAffected',
    ]);
  });

  describe('a judgement checklist', () => {
    const JUDGEMENT: Checklist = {
      tests: [
        {
          id: 'special',
          label: 'Special category data',
          citation: 'edpb-102',
          when: { fact: 'incident.specialCategoryData', op: 'eq', value: true },
          suggests: 'high_risk',
        },
        {
          id: 'many',
          label: 'Many individuals',
          citation: 'edpb-118',
          when: { fact: 'incident.individualsAffected', op: 'gt', value: 1000 },
        },
      ],
    };

    it('never computes a verdict, and points towards an outcome only from a met test', () => {
      const result = assess(JUDGEMENT, {
        entity: {},
        facts: { 'incident.specialCategoryData': true },
        lowerBounds: new Set(),
      });
      expect(result.verdict).toBe('judgement');
      expect(result.suggestedOutcome).toBeNull();
      expect(result.pointsTowards).toEqual([{ testId: 'special', outcome: 'high_risk' }]);
      expect(result.missingFacts).toEqual(['incident.individualsAffected']);
    });
  });
});
