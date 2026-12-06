import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalJson, GENESIS_HASH, nextEvent, verifyChain } from './chain';
import type { RecordChange } from './changes';
import { decisionsFile, evidenceLog, packManifest, timelineFile, VERIFY_TEXT } from './pack';
import type { StoredEvent } from './timeline';

const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const sha256Bytes = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const AT = '2026-11-14T01:44:00.000Z';
const change: RecordChange = {
  kind: 'decision',
  rationale: 'Two thresholds met.',
  decision: {
    id: 'd1',
    regimeId: 'eu-dora',
    entityIds: ['np'],
    kind: 'classification',
    outcome: 'major',
    decidedAt: AT,
    decidedBy: 'acc-t',
  },
};

function chainOf(...changes: RecordChange[]): StoredEvent[] {
  let last: StoredEvent | null = null;
  return changes.map((c) => {
    const event = nextEvent(
      last,
      { issueKey: 'INC-412', type: 'decision.recorded', payload: c, actor: 'acc-t', at: AT },
      sha256,
    );
    last = { ...event, change: c };
    return last;
  });
}

describe('evidenceLog', () => {
  it('holds every event exactly as hashed, under the names the algorithm uses', () => {
    const events = chainOf(change, change);
    const log = evidenceLog('INC-412', events);
    expect(log).toMatchObject({
      format: 'clockwork.evidence-log.v1',
      issueKey: 'INC-412',
      genesisHash: GENESIS_HASH,
    });
    expect(log.events[0]).toEqual({
      seq: 1,
      issue_key: 'INC-412',
      type: 'decision.recorded',
      payload: change,
      actor: 'acc-t',
      at: AT,
      prev_hash: GENESIS_HASH,
      hash: events[0]?.hash,
    });
  });

  it('can be verified offline with nothing but SHA-256 and the published algorithm', () => {
    const log = evidenceLog('INC-412', chainOf(change, change, change));
    let previous = log.genesisHash;
    for (const { hash, ...hashed } of log.events) {
      expect(hashed.prev_hash).toBe(previous);
      expect(sha256(canonicalJson(hashed))).toBe(hash);
      previous = hash;
    }
    expect(VERIFY_TEXT).toContain('prev_hash');
    expect(VERIFY_TEXT).toContain('SHA-256');
  });

  it('agrees with the chain check Clockwork runs', () => {
    expect(verifyChain(chainOf(change, change), sha256)).toEqual({ valid: true });
  });
});

describe('decisionsFile', () => {
  it('keeps every decision record with its rationale, oldest first', () => {
    expect(decisionsFile('INC-412', [change])).toEqual({
      format: 'clockwork.decisions.v1',
      issueKey: 'INC-412',
      decisions: [{ ...change.decision, rationale: 'Two thresholds met.' }],
    });
    expect(
      decisionsFile('INC-412', [
        { kind: 'resume', pauseId: 'p', obligationKey: 'k', resumedAt: AT },
      ]).decisions,
    ).toEqual([]);
  });
});

describe('packManifest', () => {
  it('lists each file with its size and SHA-256, and the chain it covers', () => {
    const bytes = new TextEncoder().encode('hello');
    const manifest = packManifest(
      {
        issueKey: 'INC-412',
        generatedAt: AT,
        generatedBy: 'acc-t',
        chain: { status: 'valid', events: 2, headHash: 'a'.repeat(64) },
        files: [{ path: 'evidence-log.json', bytes }],
      },
      sha256Bytes,
    );
    expect(manifest).toEqual({
      format: 'clockwork.evidence-pack.v1',
      issueKey: 'INC-412',
      generatedAt: AT,
      generatedBy: 'acc-t',
      chain: { status: 'valid', events: 2, headHash: 'a'.repeat(64) },
      files: [{ path: 'evidence-log.json', bytes: 5, sha256: sha256Bytes(bytes) }],
    });
  });
});

describe('timelineFile (F7.4)', () => {
  it('names who acted, and Clockwork itself for an event no person recorded', () => {
    const entry = {
      seq: 1,
      at: '2026-11-14T01:12:00.000Z',
      type: 'escalation.fired',
      category: 'clock' as const,
      actor: null,
      title: 'Owner chased',
      details: [],
      hash: 'a'.repeat(64),
      prevHash: '0'.repeat(64),
    };
    const file = timelineFile('INC-412', [entry, { ...entry, seq: 2, actor: 'acc-t' }], (id) =>
      id === 'system' ? 'Clockwork' : 'Tomasz Nowak',
    );
    expect(file).toEqual({
      format: 'clockwork.timeline.v1',
      issueKey: 'INC-412',
      entries: [
        { seq: 1, at: entry.at, title: 'Owner chased', by: 'Clockwork', hash: entry.hash },
        { seq: 2, at: entry.at, title: 'Owner chased', by: 'Tomasz Nowak', hash: entry.hash },
      ],
    });
  });
});
