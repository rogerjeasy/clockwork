import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import type { Decision } from '../obligations/decisions';
import type { AwarenessStatement } from '../awareness/statement';
import type { RecordChange } from './changes';
import { replay } from './replay';
import type { StoredEvent, TimelineContext } from './timeline';

const CREATED = '2026-11-14T01:12:00.000Z';
const DORA = 'northwind-payments:eu-dora:initial';
const CONTEXT: TimelineContext = {
  regimes: BUILTIN_REGIMES,
  obligationTitle: (key) => key,
  entityName: (id) => id,
};
const decision: Decision = {
  id: 'd1',
  regimeId: 'eu-dora',
  entityIds: ['northwind-payments'],
  kind: 'classification',
  outcome: 'major',
  decidedAt: '2026-11-14T01:44:00.000Z',
  decidedBy: 'acc-tomasz',
};
const awareness: AwarenessStatement = {
  id: 'a1',
  outcome: 'corrected',
  at: '2026-11-14T00:58:00.000Z',
  previousAt: CREATED,
  recordedAt: '2026-11-14T01:30:00.000Z',
  recordedBy: 'acc-tomasz',
  reason: 'Paged before the ticket.',
  signals: [],
  seenSignalIds: [],
  unavailableSources: [],
  signalsHash: 'c'.repeat(64),
};

function event(seq: number, at: string, change: RecordChange | null, type = 'x'): StoredEvent {
  return {
    seq,
    issueKey: 'INC-412',
    type,
    payload: change ?? { unknown: true },
    actor: 'acc-tomasz',
    at,
    prevHash: 'b'.repeat(64),
    hash: 'a'.repeat(64),
    change,
  };
}

const EVENTS = [
  event(
    1,
    '2026-11-14T01:30:00.000Z',
    { kind: 'awareness', statement: awareness },
    'awareness.stated',
  ),
  event(
    2,
    '2026-11-14T01:44:00.000Z',
    { kind: 'decision', decision, rationale: 'Major.' },
    'decision.recorded',
  ),
  event(3, '2026-11-14T02:00:00.000Z', null, 'later.kind'),
];

describe('replay (F7.4)', () => {
  it('rebuilds the clocks after each event, from the chain alone', () => {
    const result = replay({
      events: EVENTS,
      createdAt: CREATED,
      profile: DEMO_PROFILE,
      regimes: BUILTIN_REGIMES,
      context: CONTEXT,
    });
    const [aware, decided, unknown] = result.steps;
    expect(aware).toMatchObject({ seq: 1, asOf: EVENTS[0]?.at, awarenessAt: awareness.at });
    const doraBefore = aware?.clocks.find((clock) => clock.key === DORA);
    const doraAfter = decided?.clocks.find((clock) => clock.key === DORA);
    expect(doraBefore?.state).toBe('needs_decision');
    expect(doraAfter).toMatchObject({ state: 'running', dueAt: '2026-11-14T05:44:00.000Z' });
    // An event this version does not model changes nothing, and is still a step.
    expect(unknown?.clocks).toEqual(decided?.clocks);
    expect(result.obligations.map((obligation) => obligation.key)).toContain(DORA);
    expect(
      result.steps.every((step) => step.clocks.every((clock) => clock.state !== 'not_required')),
    ).toBe(true);
  });

  it('has no clocks without an entity profile', () => {
    const result = replay({
      events: EVENTS.slice(0, 1),
      createdAt: CREATED,
      profile: null,
      regimes: BUILTIN_REGIMES,
      context: CONTEXT,
    });
    expect(result).toEqual({
      steps: [expect.objectContaining({ seq: 1, clocks: [] })],
      obligations: [],
    });
  });
});
