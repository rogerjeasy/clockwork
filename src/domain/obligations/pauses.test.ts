import { describe, expect, it } from 'vitest';
import { pauseWindows } from './pauses';
import type { Pause } from './records';

// Pauses of one obligation's clock, read the way 45 CFR 164.412 delays a
// notice: an oral statement for at most 30 days unless a written one follows
// within them, a written one for the period it states.

const DAY = 24 * 60 * 60 * 1000;
const ZONE = 'America/New_York';
const pause = (over: Partial<Pause> = {}): Pause => ({
  id: 'p1',
  obligationKey: 'k',
  pausedAt: '2026-07-01T14:00:00.000Z',
  resumedAt: null,
  reason: 'FBI request',
  ...over,
});
const run = (pauses: readonly Pause[], now: string, oralLimitDays: number | null = 30) =>
  pauseWindows(pauses, { now, zone: ZONE, oralLimitDays });

describe('pauseWindows', () => {
  it('counts a resumed pause and keeps an open one active, with no end of its own', () => {
    expect(
      run([pause({ resumedAt: '2026-07-03T14:00:00.000Z' })], '2026-07-10T00:00:00.000Z'),
    ).toEqual({ pausedMs: 2 * DAY, active: null });
    expect(run([pause()], '2026-07-10T00:00:00.000Z')).toEqual({
      pausedMs: 0,
      active: { ...pause(), endsAt: null },
    });
  });

  it('ends an oral statement’s delay by itself after 30 calendar days (164.412(b))', () => {
    const oral = pause({ statement: 'oral' });
    expect(run([oral], '2026-07-20T00:00:00.000Z').active?.endsAt).toBe('2026-07-31T14:00:00.000Z');
    expect(run([oral], '2026-08-01T00:00:00.000Z')).toEqual({ pausedMs: 30 * DAY, active: null });
  });

  it('counts the 30 days in the regulator’s zone across a DST change', () => {
    const oral = pause({ statement: 'oral', pausedAt: '2026-10-20T14:00:00.000Z' });
    // 10:00 EDT on 20 October to 10:00 EST on 19 November: 30 days and an hour.
    expect(run([oral], '2026-12-01T00:00:00.000Z').pausedMs).toBe(30 * DAY + 60 * 60 * 1000);
  });

  it('ends an oral delay when it is resumed earlier', () => {
    const oral = pause({ statement: 'oral', resumedAt: '2026-07-11T14:00:00.000Z' });
    expect(run([oral], '2026-08-15T00:00:00.000Z').pausedMs).toBe(10 * DAY);
  });

  it('lets a written statement given within the 30 days replace the oral one, for its own period', () => {
    const oral = pause({ statement: 'oral' });
    const written = pause({
      id: 'p2',
      statement: 'written',
      pausedAt: '2026-07-21T14:00:00.000Z',
      until: '2026-09-14T14:00:00.000Z',
    });
    // Day 75 from the oral statement: the written period has ended.
    expect(run([written, oral], '2026-09-14T14:00:00.000Z')).toEqual({
      pausedMs: 75 * DAY,
      active: null,
    });
    expect(run([oral, written], '2026-08-10T00:00:00.000Z')).toEqual({
      pausedMs: 20 * DAY,
      active: { ...written, endsAt: '2026-09-14T14:00:00.000Z' },
    });
  });

  it('keeps a written delay with no stated period until it is resumed', () => {
    expect(run([pause({ statement: 'written' })], '2026-12-01T00:00:00.000Z').active?.endsAt).toBe(
      null,
    );
  });

  it('applies no 30-day limit where the rule sets none', () => {
    expect(run([pause({ statement: 'oral' })], '2026-09-01T00:00:00.000Z', null).active).not.toBe(
      null,
    );
  });

  it('ends a written delay at the period it states, or earlier when resumed', () => {
    const written = pause({ statement: 'written', until: '2026-07-15T14:00:00.000Z' });
    expect(run([written], '2026-08-01T00:00:00.000Z').pausedMs).toBe(14 * DAY);
    expect(
      run([{ ...written, resumedAt: '2026-07-05T14:00:00.000Z' }], '2026-08-01T00:00:00.000Z')
        .pausedMs,
    ).toBe(4 * DAY);
  });
});
