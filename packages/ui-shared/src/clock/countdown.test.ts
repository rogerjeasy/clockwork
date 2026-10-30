import { describe, expect, it } from 'vitest';
import { formatSpan, refreshEveryMs } from './countdown';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatSpan (DESIGN.md S2)', () => {
  it.each([
    [27 * DAY + 3 * HOUR + 59 * MINUTE, '27d 3h'],
    [DAY, '1d 0h'],
    [2 * HOUR + 14 * MINUTE + 59 * SECOND, '2h 14m'],
    [HOUR, '1h 0m'],
    [47 * MINUTE + 30 * SECOND, '47m'],
    [5 * MINUTE, '5m'],
    [4 * MINUTE + 30 * SECOND + 900, '4m 30s'],
    [59 * SECOND, '0m 59s'],
    [0, '0m 0s'],
  ])('formats %i ms as %s, rounding down so time is never overstated', (ms, text) => {
    expect(formatSpan(ms)).toBe(text);
  });

  it('formats an overdue span by its size', () => {
    expect(formatSpan(-(2 * HOUR + 14 * MINUTE))).toBe('2h 14m');
  });
});

describe('refreshEveryMs', () => {
  it('ticks every second only in the last five minutes', () => {
    expect(refreshEveryMs(5 * MINUTE)).toBe(MINUTE);
    expect(refreshEveryMs(5 * MINUTE - 1)).toBe(SECOND);
    expect(refreshEveryMs(-HOUR)).toBe(MINUTE);
  });
});
