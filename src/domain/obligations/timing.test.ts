import { describe, expect, it } from 'vitest';
import { crossedThresholds } from './timing';

const START = '2026-11-14T01:00:00.000Z';
const DUE_4H = '2026-11-14T05:00:00.000Z';
const at = (hhmm: string) => `2026-11-14T${hhmm}:00.000Z`;

describe('crossedThresholds', () => {
  const crossed = (now: string, dueAt = DUE_4H) =>
    crossedThresholds({ startedAt: START, dueAt, now, thresholds: [0.5, 0.75, 0.9] });

  it('lists the fractions of the clock already elapsed', () => {
    expect(crossed(at('04:05'))).toEqual([0.5, 0.75]);
  });

  it('adds 1 for overdue once the due instant passes', () => {
    expect(crossed(DUE_4H)).toEqual([0.5, 0.75, 0.9, 1]);
  });

  it('treats a clock with no length as fully elapsed', () => {
    expect(crossed(START, START)).toEqual([0.5, 0.75, 0.9, 1]);
  });

  it('is empty before the first threshold', () => {
    expect(crossed(at('01:30'))).toEqual([]);
  });
});
