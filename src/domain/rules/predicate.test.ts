import type { Predicate } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { evaluatePredicate, type FactValues } from './predicate';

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
});
