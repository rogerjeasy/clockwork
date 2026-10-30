import { describe, expect, it } from 'vitest';
import { addHours } from '@clockwork/shared/time';
import { evaluate } from './evaluate';
import type { ObligationState } from './obligations/view';
import { BUILTIN_REGIMES, DEMO_PROFILE } from './rules/builtin';

// Property (ARCHITECTURE.md §19): with the records fixed, an obligation's state
// never moves backwards as `now` advances. Pause and resume are records, so
// they are outside this property.
const RANK: Partial<Record<ObligationState, number>> = {
  needs_decision: 0,
  not_started: 0,
  running: 1,
  target: 1,
  due_soon: 2,
  overdue: 3,
  target_passed: 3,
};

const AWARE = '2026-11-14T01:12:00.000Z';

const DECIDED_AT = addHours(AWARE, 1);

// Hourly for the first four days, where every clock in the rules changes
// state, then daily out to 40 days for the month-long final reports.
const HOURS = [
  ...Array.from({ length: 97 }, (_, hour) => hour),
  ...Array.from({ length: 36 }, (_, day) => (day + 5) * 24),
];

/** Every regime decided with its last notifiable outcome, one hour after awareness. */
const DECISIONS = DEMO_PROFILE.entities.flatMap((entity) =>
  BUILTIN_REGIMES.map((regime) => ({
    id: `${entity.id}-${regime.id}`,
    regimeId: regime.id,
    entityIds: [entity.id],
    kind: regime.trigger.decision_kind,
    outcome: regime.trigger.outcomes.filter((outcome) => outcome.notifiable).at(-1)?.id ?? '',
    decidedAt: DECIDED_AT,
    decidedBy: 'property',
  })),
);

/** State ranks per obligation as `now` steps hourly from `from`, with the records fixed. */
function statesOverTime(decisions: typeof DECISIONS, from: string): Map<string, number[]> {
  const ranks = new Map<string, number[]>();
  for (const hour of HOURS) {
    const result = evaluate({
      profile: DEMO_PROFILE,
      regimes: BUILTIN_REGIMES,
      now: addHours(from, hour),
      incident: {
        awarenessAt: AWARE,
        entityIds: null,
        decisions,
        submissions: [],
        pauses: [],
        extensions: [],
        manualObligations: [],
      },
    });
    for (const obligation of result.obligations) {
      const rank = RANK[obligation.state];
      if (rank === undefined) throw new Error(`Unexpected state ${obligation.state}`);
      ranks.set(obligation.key, [...(ranks.get(obligation.key) ?? []), rank]);
    }
  }
  return ranks;
}

describe('state monotonicity', () => {
  it.each([
    ['with no decisions', [], AWARE],
    ['with every regime decided notifiable', DECISIONS, DECIDED_AT],
  ])(
    'never moves an obligation backwards in time %s',
    { timeout: 20_000 },
    (_label, decisions, from) => {
      for (const [key, ranks] of statesOverTime(decisions, from)) {
        const backwards = ranks.findIndex(
          (rank, index) => index > 0 && rank < (ranks[index - 1] ?? 0),
        );
        expect(backwards, key).toBe(-1);
      }
    },
  );
});
