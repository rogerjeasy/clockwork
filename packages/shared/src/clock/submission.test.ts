import { describe, expect, it } from 'vitest';
import { earliestSubmission } from './submission';

const AWARE = '2026-11-14T01:12:00.000Z';
const obligation = (event: string, startedAt: string | null) => ({
  startedAt,
  clocks: [
    { id: 'c1', anchor: { event } },
    { id: 'other', anchor: { event: 'awareness' } },
  ],
  escalation: { window: startedAt === null ? null : { clockId: 'c1' } },
});

describe('earliestSubmission', () => {
  it('lets a notice be filed from awareness on, even before the decision was entered', () => {
    // The decision may be typed in after the notice went out; its anchor is no floor.
    expect(earliestSubmission(obligation('decision', '2026-11-14T09:10:00.000Z'), AWARE)).toBe(
      AWARE,
    );
    expect(earliestSubmission(obligation('awareness', AWARE), AWARE)).toBe(AWARE);
  });

  it('holds a report that follows another back to that submission', () => {
    expect(earliestSubmission(obligation('submission', '2026-11-14T05:40:00.000Z'), AWARE)).toBe(
      '2026-11-14T05:40:00.000Z',
    );
  });

  it('falls back to awareness for an obligation without a governing clock', () => {
    // A hand-added obligation has no clocks; its window is its own.
    expect(
      earliestSubmission(
        { startedAt: '2026-11-14T09:00:00.000Z', clocks: [], escalation: { window: null } },
        AWARE,
      ),
    ).toBe(AWARE);
  });
});
