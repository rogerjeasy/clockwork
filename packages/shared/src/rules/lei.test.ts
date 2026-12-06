import { describe, expect, it } from 'vitest';
import { isLei, leiCheckDigits } from './lei';

// Published LEIs from the GLEIF register: Deutsche Börse AG and Apple Inc.
const REAL = ['529900T8BM49AURSDO55', 'HWUPKR0MPOU8FGXBT394'];

describe('isLei (ISO 17442, ISO 7064 mod 97-10)', () => {
  it.each(REAL)('accepts the published LEI %s', (lei) => {
    expect(isLei(lei)).toBe(true);
  });

  it('refuses a published LEI with one character changed', () => {
    expect(isLei('529900T8BM49AURSDO56')).toBe(false);
    expect(isLei('529900T8BM49AURSDP55')).toBe(false);
  });

  it('refuses the wrong length, lower case and check characters that are not digits', () => {
    expect(isLei('529900T8BM49AURSDO5')).toBe(false);
    expect(isLei('529900T8BM49AURSDO555')).toBe(false);
    expect(isLei('529900t8bm49aursdo55')).toBe(false);
    expect(isLei('529900T8BM49AURSDOA5')).toBe(false);
    expect(isLei('529900T8BM49AURS-O55')).toBe(false);
  });
});

describe('leiCheckDigits', () => {
  it('gives the check digits of a published LEI from its first 18 characters', () => {
    expect(leiCheckDigits('529900T8BM49AURSDO')).toBe('55');
    expect(leiCheckDigits('HWUPKR0MPOU8FGXBT3')).toBe('94');
  });

  it('pads check digits below ten, so every LEI it completes is valid', () => {
    const prefix = '00DEMONORTHWINDDIG';
    expect(leiCheckDigits(prefix)).toBe('02');
    expect(isLei(`${prefix}02`)).toBe(true);
  });

  it('refuses a prefix that is not 18 upper-case letters and digits', () => {
    expect(() => leiCheckDigits('529900T8BM49AURSD')).toThrow(RangeError);
    expect(() => leiCheckDigits('529900t8bm49aursdo')).toThrow(RangeError);
  });
});
