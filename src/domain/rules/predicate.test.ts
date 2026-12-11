import type { Entity, FactPath, Predicate } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { entityFacts, evaluatePredicate, type FactValues } from './predicate';

const facts: FactValues = {
  'entity.sectorTags': ['payment_institution', 'gdpr_controller'],
  'entity.jurisdictions': ['EU', 'IE'],
  'entity.country': 'IE',
};

const tags = (op: 'anyOf' | 'noneOf', value: string[]): Predicate => ({
  fact: 'entity.sectorTags',
  op,
  value,
});

describe('evaluatePredicate', () => {
  it('matches a list fact that shares any value', () => {
    expect(
      evaluatePredicate(tags('anyOf', ['credit_institution', 'payment_institution']), facts),
    ).toBe(true);
    expect(evaluatePredicate(tags('anyOf', ['insurer']), facts)).toBe(false);
  });

  it('matches a scalar fact that is one of the values', () => {
    expect(
      evaluatePredicate({ fact: 'entity.country', op: 'anyOf', value: ['IE', 'DE'] }, facts),
    ).toBe(true);
  });

  it('negates membership with noneOf', () => {
    expect(evaluatePredicate(tags('noneOf', ['insurer']), facts)).toBe(true);
    expect(evaluatePredicate(tags('noneOf', ['gdpr_controller']), facts)).toBe(false);
  });

  it('compares scalars with eq, and treats eq on a list as membership', () => {
    expect(evaluatePredicate({ fact: 'entity.country', op: 'eq', value: 'IE' }, facts)).toBe(true);
    expect(evaluatePredicate({ fact: 'entity.jurisdictions', op: 'eq', value: 'UK' }, facts)).toBe(
      false,
    );
  });

  it('returns null, not false, when a fact is missing, so the caller fails closed', () => {
    expect(evaluatePredicate(tags('anyOf', ['insurer']), {})).toBeNull();
  });

  it('combines with all: false wins, then unknown, then true', () => {
    expect(
      evaluatePredicate({ all: [tags('anyOf', ['insurer']), tags('anyOf', ['x'])] }, facts),
    ).toBe(false);
    expect(
      evaluatePredicate(
        {
          all: [
            tags('anyOf', ['gdpr_controller']),
            { fact: 'entity.country', op: 'eq', value: 'IE' },
          ],
        },
        { 'entity.sectorTags': ['gdpr_controller'] },
      ),
    ).toBeNull();
    expect(evaluatePredicate({ all: [tags('anyOf', ['gdpr_controller'])] }, facts)).toBe(true);
  });

  it('combines with any: true wins, then unknown, then false', () => {
    expect(
      evaluatePredicate(
        { any: [tags('anyOf', ['insurer']), tags('anyOf', ['gdpr_controller'])] },
        facts,
      ),
    ).toBe(true);
    expect(
      evaluatePredicate(
        { any: [tags('anyOf', ['insurer']), { fact: 'entity.country', op: 'eq', value: 'IE' }] },
        { 'entity.sectorTags': [] },
      ),
    ).toBeNull();
    expect(evaluatePredicate({ any: [tags('anyOf', ['insurer'])] }, facts)).toBe(false);
  });

  it('negates with not, keeping unknown as unknown', () => {
    expect(evaluatePredicate({ not: tags('anyOf', ['insurer']) }, facts)).toBe(true);
    expect(evaluatePredicate({ not: tags('anyOf', ['insurer']) }, {})).toBeNull();
  });

  describe('numbers (thresholds such as DORA RTS Art. 9)', () => {
    const turnover = (op: 'gt' | 'gte' | 'lt' | 'lte', value: number): Predicate => ({
      fact: 'entity.annualTurnoverEur',
      op,
      value,
    });
    const at = (amount: number): FactValues => ({ 'entity.annualTurnoverEur': amount });

    it('compares strictly with gt and lt, as "higher than" and "lower than" read', () => {
      expect(evaluatePredicate(turnover('gt', 100_000), at(100_000))).toBe(false);
      expect(evaluatePredicate(turnover('gt', 100_000), at(100_000.01))).toBe(true);
      expect(evaluatePredicate(turnover('lt', 100_000), at(100_000))).toBe(false);
      expect(evaluatePredicate(turnover('lt', 100_000), at(99_999))).toBe(true);
    });

    it('includes the bound with gte and lte, as "two or more" reads', () => {
      expect(evaluatePredicate(turnover('gte', 2), at(2))).toBe(true);
      expect(evaluatePredicate(turnover('gte', 2), at(1))).toBe(false);
      expect(evaluatePredicate(turnover('lte', 2), at(2))).toBe(true);
      expect(evaluatePredicate(turnover('lte', 2), at(3))).toBe(false);
    });

    it('never matches a comparison against a value that is not a number', () => {
      // Validation refuses this pairing at load; the engine still answers safely.
      const country: Predicate = { fact: 'entity.country', op: 'gt', value: 1 };
      expect(evaluatePredicate(country, facts)).toBe(false);
      expect(
        evaluatePredicate({ fact: 'entity.annualTurnoverEur', op: 'eq', value: '5' }, at(5)),
      ).toBe(false);
    });

    it('is unknown when the number is unknown', () => {
      expect(evaluatePredicate(turnover('gt', 1), {})).toBeNull();
    });
  });

  describe('lower bounds (F2 D17): a derived count is "at least" this much', () => {
    const states = (op: 'gt' | 'gte' | 'lt' | 'lte', value: number): Predicate => ({
      fact: 'incident.memberStatesAffected',
      op,
      value,
    });
    const atLeast = (count: number) =>
      [
        { 'incident.memberStatesAffected': count },
        new Set<FactPath>(['incident.memberStatesAffected']),
      ] as const;

    it('meets a "two or more" threshold the lower bound already reaches', () => {
      expect(evaluatePredicate(states('gte', 2), ...atLeast(5))).toBe(true);
    });

    it('leaves a threshold the lower bound does not reach open, never not met', () => {
      expect(evaluatePredicate(states('gte', 2), ...atLeast(1))).toBeNull();
      expect(evaluatePredicate(states('gt', 2), ...atLeast(2))).toBeNull();
    });

    it('fails an upper limit the lower bound already passes, and leaves the rest open', () => {
      expect(evaluatePredicate(states('lt', 2), ...atLeast(3))).toBe(false);
      expect(evaluatePredicate(states('lte', 2), ...atLeast(1))).toBeNull();
    });
  });

  describe('choices known only as "at least these" (recurring incidents, ADR-54)', () => {
    const media: Predicate = { fact: 'incident.reputationalImpact', op: 'anyOf', value: ['media'] };
    const noMedia: Predicate = {
      fact: 'incident.reputationalImpact',
      op: 'noneOf',
      value: ['media'],
    };
    const seen = (...values: string[]) =>
      [
        { 'incident.reputationalImpact': values },
        new Set<FactPath>(['incident.reputationalImpact']),
      ] as const;

    it('meets a choice already seen, and leaves one not yet seen open', () => {
      expect(evaluatePredicate(media, ...seen('complaints', 'media'))).toBe(true);
      expect(evaluatePredicate(media, ...seen('complaints'))).toBeNull();
    });

    it('fails an exclusion already broken, and leaves the rest open', () => {
      expect(evaluatePredicate(noMedia, ...seen('media'))).toBe(false);
      expect(evaluatePredicate(noMedia, ...seen('complaints'))).toBeNull();
    });
  });

  describe('uncertain choices (review: suspected is not no)', () => {
    const access = (value: string): FactValues => ({ 'incident.maliciousIntent': value });

    it('leaves a test open when the value is an uncertain choice it does not name', () => {
      const confirmedOnly: Predicate = {
        fact: 'incident.maliciousIntent',
        op: 'anyOf',
        value: ['confirmed'],
      };
      expect(evaluatePredicate(confirmedOnly, access('suspected'))).toBeNull();
      expect(evaluatePredicate(confirmedOnly, access('none'))).toBe(false);
    });

    it('counts an uncertain choice a test names, as NIS2’s "suspectedly malicious" does', () => {
      const suspectedOrConfirmed: Predicate = {
        fact: 'incident.maliciousIntent',
        op: 'anyOf',
        value: ['suspected', 'confirmed'],
      };
      expect(evaluatePredicate(suspectedOrConfirmed, access('suspected'))).toBe(true);
    });

    it('leaves a test open when several values include an uncertain choice it does not name', () => {
      const confirmedOnly: Predicate = {
        fact: 'incident.maliciousIntent',
        op: 'anyOf',
        value: ['confirmed'],
      };
      const several = (...values: string[]): FactValues => ({ 'incident.maliciousIntent': values });
      expect(evaluatePredicate(confirmedOnly, several('none', 'suspected'))).toBeNull();
      expect(evaluatePredicate(confirmedOnly, several('suspected', 'confirmed'))).toBe(true);
      expect(evaluatePredicate(confirmedOnly, several('none'))).toBe(false);
    });

    it('leaves an exclusion open on an uncertain choice it does not name', () => {
      const notConfirmed: Predicate = {
        fact: 'incident.maliciousIntent',
        op: 'noneOf',
        value: ['confirmed'],
      };
      expect(evaluatePredicate(notConfirmed, access('suspected'))).toBeNull();
      expect(evaluatePredicate(notConfirmed, access('confirmed'))).toBe(false);
      const isConfirmed: Predicate = {
        fact: 'incident.maliciousIntent',
        op: 'eq',
        value: 'confirmed',
      };
      expect(evaluatePredicate(isConfirmed, access('suspected'))).toBeNull();
    });
  });
});

describe('entityFacts', () => {
  const entity: Entity = {
    id: 'northwind-payments',
    name: 'Northwind Payments Ltd',
    country: 'IE',
    zone: 'Europe/Dublin',
    calendar: 'ie-public',
    jurisdictions: ['EU', 'IE'],
    sectorTags: ['credit_institution'],
    regulators: {},
  };

  it('gives the annual turnover only when the profile states it, so a missing one stays unknown', () => {
    expect(entityFacts(entity)).not.toHaveProperty(['entity.annualTurnoverEur']);
    expect(entityFacts({ ...entity, annualTurnoverEur: 2_000_000 })).toMatchObject({
      'entity.annualTurnoverEur': 2_000_000,
    });
  });
});
