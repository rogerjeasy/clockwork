import { describe, expect, it } from 'vitest';
import { parseNumber } from './format';

describe('parseNumber (review: "150,000" must never become 150)', () => {
  it.each([
    ['150,000', 'en-GB', 150_000],
    ['150 000', 'en-GB', 150_000],
    ['2.5', 'en-GB', 2.5],
    ['1,234.5', 'en-GB', 1234.5],
    ['150.000', 'de-DE', 150_000],
    ['2,5', 'de-DE', 2.5],
    ['1 234,5', 'fr-FR', 1234.5],
  ])('reads %s in %s as %d', (text, locale, value) => {
    expect(parseNumber(text, locale)).toBe(value);
  });

  it.each([
    ['', 'en-GB'],
    ['abc', 'en-GB'],
    ['-3', 'en-GB'],
    ['1.2.3', 'en-GB'],
    ['1,23', 'en-GB'],
  ])('refuses %s in %s rather than guess', (text, locale) => {
    expect(parseNumber(text, locale)).toBeNull();
  });
});
