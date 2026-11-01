import { describe, expect, it } from 'vitest';
import { counterpartName, obligationTitle } from './view';

describe('obligationTitle', () => {
  it('names an obligation by its regime and label', () => {
    const regime = { id: 'eu-dora', version: '2026.10', name: 'DORA', shortName: 'DORA' };
    expect(obligationTitle({ regime, label: 'Initial notification' })).toBe(
      'DORA · Initial notification',
    );
  });
});

describe('counterpartName', () => {
  it('names a regulator, a party, or the regulator key still to be named', () => {
    expect(
      counterpartName({
        counterpart: {
          kind: 'regulator',
          name: 'Central Bank of Ireland',
          shortName: 'CBI',
          zone: 'Europe/Dublin',
        },
      }),
    ).toBe('Central Bank of Ireland');
    expect(counterpartName({ counterpart: { kind: 'party', name: 'Acme Ltd' } })).toBe('Acme Ltd');
    expect(counterpartName({ counterpart: { kind: 'missing_regulator', regulator: 'dora' } })).toBe(
      'dora',
    );
  });
});
