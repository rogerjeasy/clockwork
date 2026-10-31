import { describe, expect, it } from 'vitest';
import { isUnanswered, NOTICE_COPY } from './notice';

describe('isUnanswered', () => {
  it('counts null, an empty list and blank text as unanswered, and anything else as an answer', () => {
    expect([null, [], '  '].map(isUnanswered)).toEqual([true, true, true]);
    expect([false, 0, ['IE'], 'EUR'].map(isUnanswered)).toEqual([false, false, false, false]);
  });
});

describe('NOTICE_COPY.masked', () => {
  it('counts the masked details', () => {
    expect(NOTICE_COPY.masked(1)).toBe('1 flagged detail was masked in the file.');
    expect(NOTICE_COPY.masked(3)).toBe('3 flagged details were masked in the file.');
  });
});
