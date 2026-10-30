import { describe, expect, it } from 'vitest';
import { timingOf } from './timing';

const START = '2026-11-14T01:00:00.000Z';
const DUE_4H = '2026-11-14T05:00:00.000Z';
const at = (hhmm: string) => `2026-11-14T${hhmm}:00.000Z`;

describe('timingOf (DESIGN.md §2)', () => {
  const hard = (now: string, dueAt = DUE_4H) =>
    timingOf({ startedAt: START, dueAt, mode: 'hard', now });

  it('is running while plenty of time is left', () => {
    expect(hard(at('02:00'))).toBe('running');
  });

  it('is due soon under 2 h left, even on a short clock', () => {
    expect(hard(at('03:01'))).toBe('due_soon');
  });

  it('is due soon under 25 % left on a long clock', () => {
    // 30-day clock with 6 days left (20 %).
    expect(hard('2026-12-08T01:00:00.000Z', '2026-12-14T01:00:00.000Z')).toBe('due_soon');
    expect(hard('2026-12-01T01:00:00.000Z', '2026-12-14T01:00:00.000Z')).toBe('running');
  });

  it('is overdue from the due instant on', () => {
    expect(hard(DUE_4H)).toBe('overdue');
  });

  it('gives soft clocks a target that can pass but never goes overdue', () => {
    expect(timingOf({ startedAt: START, dueAt: DUE_4H, mode: 'soft', now: at('04:30') })).toBe(
      'target',
    );
    expect(timingOf({ startedAt: START, dueAt: DUE_4H, mode: 'soft', now: at('06:00') })).toBe(
      'target_passed',
    );
  });
});
