import { describe, expect, it } from 'vitest';
import { COPY } from '../copy';
import { counterpartName, obligationTitle } from './obligationText';

describe('obligation text', () => {
  it('names the counterpart briefly', () => {
    expect(
      counterpartName({
        kind: 'regulator',
        name: 'Central Bank of Ireland',
        shortName: 'CBI',
        zone: 'Europe/Dublin',
      }),
    ).toBe('CBI');
    expect(counterpartName({ kind: 'party', name: 'Acme Ltd' })).toBe('Acme Ltd');
    expect(counterpartName({ kind: 'missing_regulator', regulator: 'cbi' })).toBe(
      COPY.obligation.missingRegulator,
    );
  });

  it('titles an obligation by regime and label', () => {
    expect(obligationTitle({ regime: { shortName: 'DORA' }, label: 'Initial notification' })).toBe(
      'DORA · Initial notification',
    );
  });
});
