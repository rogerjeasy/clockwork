import { BOARDS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { latestDecision, liveRows, nextDeadline, stateCounts } from './model';

const at = (iso: string) => Date.parse(iso);

describe('liveRows', () => {
  it('re-derives states at the current time and sorts them for the board', () => {
    // The decided board was evaluated at 04:50; by 05:50 DORA's initial deadline (05:44) has passed.
    const rows = liveRows(BOARDS.decided, at('2026-11-14T05:50:00.000Z'));
    expect(rows[0]).toMatchObject({
      obligation: { key: 'northwind-payments:eu-dora:initial' },
      state: 'overdue',
    });
    expect(rows.at(-1)?.state).toBe('not_required');
  });
});

describe('nextDeadline', () => {
  it('is the soonest running deadline, including a provisional one awaiting its decision', () => {
    expect(
      nextDeadline(liveRows(BOARDS.decided, at('2026-11-14T04:50:00.000Z')))?.obligation.key,
    ).toBe('northwind-payments:eu-dora:initial');
    expect(
      nextDeadline(liveRows(BOARDS.fresh, at('2026-11-14T02:00:00.000Z')))?.obligation
        .awaitingDecision,
    ).toBe(true);
  });

  it('is empty when nothing is running', () => {
    expect(
      nextDeadline(liveRows(BOARDS.missingProfile, at('2026-11-14T02:00:00.000Z'))),
    ).toBeUndefined();
  });
});

describe('stateCounts', () => {
  it('gives at most three counts, most urgent first (DESIGN.md S1)', () => {
    const counts = stateCounts(liveRows(BOARDS.overdue, at('2026-11-14T06:30:00.000Z')));
    expect(counts.length).toBeLessThanOrEqual(3);
    expect(counts[0]).toEqual({ state: 'overdue', count: 1 });
  });
});

describe('latestDecision', () => {
  it('is the most recently confirmed decision, with who confirmed it', () => {
    expect(latestDecision(BOARDS.decided)).toMatchObject({
      regimeShortName: 'UK GDPR',
      outcomeLabel: "Risk to individuals' rights and freedoms",
      decidedBy: 'Daniel Byrne',
    });
    expect(latestDecision(BOARDS.fresh)).toBeUndefined();
  });
});
