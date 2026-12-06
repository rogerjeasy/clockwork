import type { AwarenessSignal } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { ObligationView } from '../obligations/view';
import {
  assessAwareness,
  awarenessEffects,
  credibleBefore,
  isCredible,
  signalsHash,
} from './assess';
import { effectiveAwareness } from './effective';
import type { AwarenessStatement } from './statement';
import { statedTimes } from './statedTime';

const CREATED = '2026-11-14T01:12:00.000Z';

function sign(
  id: string,
  at: string,
  strength: AwarenessSignal['strength'] = 'person',
): AwarenessSignal {
  return {
    id,
    source: 'comment',
    kind: 'stated.time',
    strength,
    at,
    who: null,
    summary: id,
    link: null,
  };
}

function statement(over: Partial<AwarenessStatement> = {}): AwarenessStatement {
  return {
    id: 's1',
    outcome: 'corrected',
    at: '2026-11-14T00:58:00.000Z',
    previousAt: CREATED,
    recordedAt: '2026-11-14T02:00:00.000Z',
    recordedBy: 'acc-t',
    reason: 'Paged before the ticket',
    signals: [],
    seenSignalIds: [],
    unavailableSources: [],
    signalsHash: 'h',
    ...over,
  };
}

describe('statedTimes', () => {
  it('reads a time with a zone, on the day it was written', () => {
    const [found] = statedTimes(
      'Bad night. Maya was paged at 00:58 UTC. Then the ticket.',
      CREATED,
    );
    expect(found?.at).toBe('2026-11-14T00:58:00.000Z');
    expect(found?.quote).toBe('Maya was paged at 00:58 UTC.');
  });

  it('takes the day before when the time would be after the writing', () => {
    const [found] = statedTimes('alert at 23:50 GMT', CREATED);
    expect(found?.at).toBe('2026-11-13T23:50:00.000Z');
  });

  it('reads offsets, UTC offsets, seconds and dates', () => {
    const text =
      'first 2026-11-13 22:10:05 +01:00, then 01:00 UTC+2, then 00:30Z, and 2026-11-14T00:40:00+00:00';
    expect(statedTimes(text, CREATED).map((t) => t.at)).toEqual([
      '2026-11-13T21:10:05.000Z',
      '2026-11-13T23:00:00.000Z',
      '2026-11-14T00:30:00.000Z',
      '2026-11-14T00:40:00.000Z',
    ]);
  });

  it('reads an ISO instant with a Z and fractional seconds, once', () => {
    const found = statedTimes('seen 2026-11-14T00:45:30.123Z by the probe', CREATED);
    expect(found).toHaveLength(1);
    expect(found[0]?.at).toBe('2026-11-14T00:45:30.000Z');
    // Its minutes and seconds look like a clock time with a zone; they are the same instant.
    expect(statedTimes('seen 2026-11-14T00:20:30Z', CREATED).map((t) => t.at)).toEqual([
      '2026-11-14T00:20:30.000Z',
    ]);
  });

  it('reads a fixed-offset abbreviation written in capitals, and not a lowercase word', () => {
    const at = (text: string) => statedTimes(text, '2026-11-14T12:00:00.000Z').map((t) => t.at);
    expect(at('rolled back at 05:05 CET')).toEqual(['2026-11-14T04:05:00.000Z']);
    expect(at('2026-07-01 09:00 CEST')).toEqual(['2026-07-01T07:00:00.000Z']);
    expect(at('paged 01:00 EST')).toEqual(['2026-11-14T06:00:00.000Z']);
    expect(at('met at 10:30 west of the depot, 10:31 est.')).toEqual([]);
  });

  it('ignores a time without a zone: it would be a guess', () => {
    expect(statedTimes('paged at 00:58, ticket later', CREATED)).toEqual([]);
  });

  it('shortens a long sentence to its first 200 characters', () => {
    const long = `${'x'.repeat(250)} at 00:58 UTC`;
    const quote = statedTimes(long, CREATED)[0]?.quote ?? '';
    expect(quote).toHaveLength(200);
    expect(quote.endsWith('…')).toBe(true);
  });
});

describe('effectiveAwareness', () => {
  it('is the issue creation until a person records it', () => {
    expect(effectiveAwareness(CREATED, {})).toBe(CREATED);
    expect(effectiveAwareness(CREATED, { awareness: statement() })).toBe(
      '2026-11-14T00:58:00.000Z',
    );
  });
});

describe('assessAwareness', () => {
  const early = sign('early', '2026-11-14T00:58:00.000Z');
  const close = sign('close', '2026-11-14T01:10:00.000Z', 'system');
  const context = sign('page', '2026-11-14T00:30:00.000Z', 'context');
  const base = sign('base', CREATED, 'baseline');

  it('counts only people and systems as credible', () => {
    expect([early, close, context, base].map(isCredible)).toEqual([true, true, false, false]);
    expect(credibleBefore([context, close, early, base], CREATED).map((s) => s.id)).toEqual([
      'early',
      'close',
    ]);
  });

  it('orders signs at the same instant by id', () => {
    const twin = sign('a-twin', early.at);
    expect(credibleBefore([early, twin], CREATED).map((s) => s.id)).toEqual(['a-twin', 'early']);
  });

  it('is consistent when no credible sign is earlier by the threshold', () => {
    const result = assessAwareness({
      awarenessAt: CREATED,
      signals: [close, context, base],
      statement: undefined,
      thresholdMinutes: 5,
    });
    expect(result).toMatchObject({ verdict: 'consistent', earliest: null, gapMinutes: null });
    expect(result.credible).toEqual([close]);
  });

  it('flags the earliest credible sign and the gap', () => {
    const result = assessAwareness({
      awarenessAt: CREATED,
      signals: [close, early, base],
      statement: undefined,
      thresholdMinutes: 5,
    });
    expect(result).toMatchObject({ verdict: 'earlier_sign', earliest: early, gapMinutes: 14 });
  });

  it('is reviewed once a statement saw every earlier sign, and re-opens for a new one', () => {
    const seen = statement({ outcome: 'kept', at: CREATED, seenSignalIds: ['early'] });
    const input = { awarenessAt: CREATED, statement: seen, thresholdMinutes: 5 };
    expect(assessAwareness({ ...input, signals: [early] }).verdict).toBe('reviewed');
    expect(assessAwareness({ ...input, signals: [close] }).verdict).toBe('reviewed');
    const newer = sign('newer', '2026-11-14T00:20:00.000Z');
    expect(assessAwareness({ ...input, signals: [early, newer] }).verdict).toBe('earlier_sign');
  });
});

describe('signalsHash', () => {
  it('hashes the signs by id, kind and time, in id order', () => {
    const hash = (input: string) => input;
    const a = sign('a', CREATED);
    const b = sign('b', CREATED);
    expect(signalsHash([b, a], hash)).toBe(signalsHash([a, b], hash));
    expect(signalsHash([a], hash)).toBe(
      '[{"at":"2026-11-14T01:12:00.000Z","id":"a","kind":"stated.time"}]',
    );
  });
});

describe('awarenessEffects', () => {
  const obligation = (key: string, dueAt: string | null, state = 'running') =>
    ({
      key,
      dueAt,
      state,
      label: 'Initial notification',
      regime: { id: 'eu-dora', version: '1', name: 'DORA', shortName: 'DORA' },
    }) as unknown as ObligationView;

  it('lists only what moves, earliest new deadline first, undated last', () => {
    const before = [
      obligation('a', '2026-11-15T01:12:00.000Z'),
      obligation('b', '2026-11-14T05:12:00.000Z'),
      obligation('same', '2026-11-16T00:00:00.000Z'),
      obligation('gone', '2026-11-16T00:00:00.000Z'),
      obligation('state', null),
    ];
    const after = [
      obligation('a', '2026-11-15T00:58:00.000Z'),
      obligation('b', '2026-11-14T04:58:00.000Z'),
      obligation('same', '2026-11-16T00:00:00.000Z'),
      obligation('state', null, 'overdue'),
    ];
    const effects = awarenessEffects(before, after);
    expect(effects.map((e) => e.obligationKey)).toEqual(['b', 'a', 'state']);
    expect(effects[0]).toMatchObject({
      title: 'DORA · Initial notification',
      dueBefore: '2026-11-14T05:12:00.000Z',
      dueAfter: '2026-11-14T04:58:00.000Z',
    });
    expect(
      awarenessEffects([obligation('x', null, 'overdue')], [obligation('x', null)]),
    ).toHaveLength(1);
  });
});
