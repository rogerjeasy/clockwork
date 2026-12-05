import { describe, expect, it } from 'vitest';
import {
  DRILL_COMPRESSIONS,
  realEpochMs,
  realSpanMs,
  virtualEpochMs,
  virtualInstant,
  virtualSpanMs,
  type DrillTimeline,
} from './drill';

const timeline: DrillTimeline = {
  startedAt: '2026-11-14T01:00:00.000Z',
  compression: 60,
  stopsAt: '2026-11-14T02:30:00.000Z',
};
const at = (iso: string) => Date.parse(iso);

describe('virtual time', () => {
  it('meets real time at the start and runs compression times faster after it', () => {
    expect(virtualInstant(timeline, '2026-11-14T01:00:00.000Z')).toBe('2026-11-14T01:00:00.000Z');
    // Four real minutes are a four-hour clock at 60×.
    expect(virtualInstant(timeline, '2026-11-14T01:04:00.000Z')).toBe('2026-11-14T05:00:00.000Z');
    expect(virtualEpochMs(timeline, at('2026-11-14T01:00:01.000Z'))).toBe(
      at('2026-11-14T01:01:00.000Z'),
    );
  });

  it('stops when the drill stops, so an ended drill reads the same forever', () => {
    const end = virtualInstant(timeline, '2026-11-14T02:30:00.000Z');
    // Ninety real minutes are ninety virtual hours.
    expect(end).toBe('2026-11-17T19:00:00.000Z');
    expect(virtualInstant(timeline, '2026-12-01T00:00:00.000Z')).toBe(end);
  });

  it('never runs backwards before the start', () => {
    expect(virtualInstant(timeline, '2026-11-14T00:00:00.000Z')).toBe('2026-11-14T01:00:00.000Z');
  });

  it('finds the real instant the drill’s clock read a time, while it runs', () => {
    expect(realEpochMs(timeline, at('2026-11-14T05:00:00.000Z'))).toBe(
      at('2026-11-14T01:04:00.000Z'),
    );
    expect(realEpochMs(timeline, at('2026-11-14T01:00:00.000Z'))).toBe(
      at('2026-11-14T01:00:00.000Z'),
    );
    // Before the start, and from the stop on, the clock stands still: no one real instant.
    expect(realEpochMs(timeline, at('2026-11-14T00:59:00.000Z'))).toBeNull();
    expect(realEpochMs(timeline, at('2026-11-17T19:00:00.000Z'))).toBeNull();
  });

  it('converts spans both ways', () => {
    expect(virtualSpanMs(timeline, 1_000)).toBe(60_000);
    expect(realSpanMs(timeline, 60_000)).toBe(1_000);
  });

  it('offers 60× among its compressions', () => {
    expect(DRILL_COMPRESSIONS).toContain(60);
  });
});
