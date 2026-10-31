import { describe, expect, it } from 'vitest';
import { maskFindings, scanForRedaction } from './redaction';

const kinds = (text: string, contact = false) =>
  scanForRedaction(text, { contact }).map((f) => [f.kind, text.slice(f.start, f.end)]);

describe('scanForRedaction (F5 D7)', () => {
  it('finds a card number only when it passes the Luhn check', () => {
    expect(kinds('Customer card 4111 1111 1111 1111 was declined')).toEqual([
      ['card', '4111 1111 1111 1111'],
    ]);
    expect(kinds('Card 4111-1111-1111-1112 failed')).toEqual([]);
    // A 16-digit transaction id that is not a card number stays.
    expect(kinds('Batch 1234567890123456')).toEqual([]);
  });

  it('finds an IBAN only when its check digits are right', () => {
    expect(kinds('Refund to IE29 AIBK 9311 5212 3456 78 today')).toEqual([
      ['iban', 'IE29 AIBK 9311 5212 3456 78'],
    ]);
    expect(kinds('Account IE00 AIBK 9311 5212 3456 78')).toEqual([]);
  });

  it('finds a card or an IBAN sitting next to other digits or capitals', () => {
    expect(kinds('Card 4111 1111 1111 1111 31 10 2026 declined')).toEqual([
      ['card', '4111 1111 1111 1111'],
    ]);
    expect(kinds('txn 12 4111 1111 1111 1111 failed')).toEqual([['card', '4111 1111 1111 1111']]);
    expect(kinds('Pay DE89 3704 0044 0532 0130 00 BIC COBADEFFXXX')).toEqual([
      ['iban', 'DE89 3704 0044 0532 0130 00'],
    ]);
    expect(kinds('IBAN DE89 3704 0044 0532 0130 00 2026')).toEqual([
      ['iban', 'DE89 3704 0044 0532 0130 00'],
    ]);
  });

  it('finds email addresses and international phone numbers', () => {
    expect(kinds('Reported by jane.doe@example.com on +353 1 234 5678.')).toEqual([
      ['email', 'jane.doe@example.com'],
      ['phone', '+353 1 234 5678'],
    ]);
  });

  it('reports a stretch of text once, as the card it is, even if it also looks like a phone number', () => {
    expect(kinds('Paid with +4111 1111 1111 1111')).toEqual([['card', '4111 1111 1111 1111']]);
  });

  it('never mistakes times, dates or durations for phone numbers', () => {
    expect(kinds('Detected 2026-11-14 01:12 CET, down for 3 h, 14 clients, 0.4 %')).toEqual([]);
  });

  it('allows email addresses and phone numbers in a contact field, but never a card', () => {
    expect(kinds('soc@northwind.example, +353 1 234 5678', true)).toEqual([]);
    expect(kinds('4111 1111 1111 1111', true)).toEqual([['card', '4111 1111 1111 1111']]);
  });
});

describe('maskFindings', () => {
  it('replaces each finding with what it was, keeping the rest of the text', () => {
    const text = 'Card 4111 1111 1111 1111 from jane.doe@example.com';
    expect(maskFindings(text, scanForRedaction(text, { contact: false }))).toBe(
      'Card [card number removed] from [email address removed]',
    );
  });
});
