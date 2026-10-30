import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalJson, GENESIS_HASH, nextEvent, verifyChain, type EvidenceEvent } from './chain';

const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const draft = (type: string, at: string, payload: Record<string, unknown> = {}) => ({
  issueKey: 'INC-412',
  type,
  payload,
  actor: 'acc-tomasz',
  at,
});

function chainOf(count: number): EvidenceEvent[] {
  const events: EvidenceEvent[] = [];
  for (let i = 0; i < count; i += 1) {
    events.push(
      nextEvent(
        events.at(-1) ?? null,
        draft('decision.recorded', `2026-11-14T0${String(i)}:00:00.000Z`, { n: i }),
        sha256,
      ),
    );
  }
  return events;
}

describe('canonicalJson', () => {
  it('sorts keys at every depth and drops whitespace, so equal content hashes equally', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it('refuses values JSON cannot represent faithfully', () => {
    expect(() => canonicalJson({ a: undefined })).toThrow(TypeError);
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(TypeError);
  });
});

describe('nextEvent', () => {
  it('starts a chain at seq 1 on the genesis hash', () => {
    const [first] = chainOf(1);
    expect(first).toMatchObject({ seq: 1, prevHash: GENESIS_HASH });
    expect(GENESIS_HASH).toBe('0'.repeat(64));
  });

  it('hashes the canonical form of the event with the previous hash (ARCHITECTURE.md §11)', () => {
    const [first] = chainOf(1);
    const expected = sha256(
      canonicalJson({
        seq: 1,
        issue_key: 'INC-412',
        type: 'decision.recorded',
        payload: { n: 0 },
        actor: 'acc-tomasz',
        at: '2026-11-14T00:00:00.000Z',
        prev_hash: GENESIS_HASH,
      }),
    );
    expect(first?.hash).toBe(expected);
  });

  it('links each event to the one before', () => {
    const [first, second] = chainOf(2);
    expect(second).toMatchObject({ seq: 2, prevHash: first?.hash });
  });
});

describe('verifyChain', () => {
  it('accepts an untouched chain, and an empty one', () => {
    expect(verifyChain(chainOf(3), sha256)).toEqual({ valid: true });
    expect(verifyChain([], sha256)).toEqual({ valid: true });
  });

  it('detects an edited payload at the event that was changed', () => {
    const events = chainOf(3);
    const [, second] = events;
    if (second) events[1] = { ...second, payload: { n: 99 } };
    expect(verifyChain(events, sha256)).toEqual({
      valid: false,
      brokenAt: 2,
      reason: 'hash_mismatch',
    });
  });

  it('detects a removed event as a broken link', () => {
    const [first, , third] = chainOf(3);
    if (!first || !third) throw new Error('chain too short');
    expect(verifyChain([first, third], sha256)).toEqual({
      valid: false,
      brokenAt: 3,
      reason: 'sequence_gap',
    });
  });

  it('detects a re-hashed forgery by its link to the previous hash', () => {
    const events = chainOf(2);
    const [first, second] = events;
    if (!first || !second) throw new Error('chain too short');
    const forged = nextEvent(null, draft('decision.recorded', second.at, { n: 99 }), sha256);
    expect(verifyChain([first, { ...forged, seq: 2 }], sha256)).toEqual({
      valid: false,
      brokenAt: 2,
      reason: 'broken_link',
    });
  });
});
