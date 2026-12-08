import type { ObligationState } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { openObligations } from './open';

const row = (key: string, state: ObligationState, dueAt: string | null) => ({
  key,
  state,
  dueAt,
});

describe('openObligations', () => {
  it('leaves out filed and finished obligations and orders the rest as the board does', () => {
    const rows = [
      row('later', 'running', '2026-12-09T00:00:00.000Z'),
      row('filed', 'submitted', '2026-12-08T00:00:00.000Z'),
      row('amended', 'amended', null),
      row('dropped', 'not_required', null),
      row('late', 'overdue', '2026-12-07T00:00:00.000Z'),
      row('sooner', 'running', '2026-12-08T12:00:00.000Z'),
    ];
    expect(openObligations(rows).map((o) => o.key)).toEqual(['late', 'sooner', 'later']);
  });
});
