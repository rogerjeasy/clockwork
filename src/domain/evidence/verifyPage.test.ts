import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { GENESIS_HASH, canonicalJson } from './chain';
import { evidenceLog } from './pack';
import type { StoredEvent } from './timeline';
import { VERIFY_PAGE, VERIFY_PAGE_SCRIPT } from './verifyPage';

// The page's checks, run as a reviewer's browser runs them, against Node's own
// SHA-256 and the chain the server writes.

interface Page {
  sha256(bytes: Uint8Array): string;
  canonical(value: unknown): string;
  checkChain(log: unknown): Record<string, unknown>;
  checkFiles(manifest: unknown, files: Map<string, Uint8Array>): { path: string; status: string }[];
}

// The script, in a sandbox with no document, defines its functions and stops there.
const page = runInNewContext(
  `${VERIFY_PAGE_SCRIPT}; ({ sha256, canonical, checkChain, checkFiles });`,
  { TextEncoder },
) as Page;
const nodeSha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const bytes = (text: string) => new TextEncoder().encode(text);

function chain(payloads: readonly Readonly<Record<string, unknown>>[]): StoredEvent[] {
  let prev = GENESIS_HASH;
  return payloads.map((payload, index) => {
    const event = {
      seq: index + 1,
      issueKey: 'INC-412',
      type: 'fact.entered',
      payload,
      actor: 'acc-tomasz',
      at: `2026-11-14T0${String(index + 1)}:00:00.000Z`,
      prevHash: prev,
    };
    const hash = nodeSha(
      canonicalJson({
        seq: event.seq,
        issue_key: event.issueKey,
        type: event.type,
        payload: event.payload,
        actor: event.actor,
        at: event.at,
        prev_hash: event.prevHash,
      }),
    );
    prev = hash;
    return { ...event, hash, change: null };
  });
}

describe('verify.html (F7.4)', () => {
  it('computes SHA-256 as Node does, across block boundaries and non-ASCII text', () => {
    for (const text of [
      '',
      'abc',
      'x'.repeat(55),
      'x'.repeat(56),
      'x'.repeat(64),
      'é ü — 東京'.repeat(40),
    ]) {
      expect(page.sha256(bytes(text))).toBe(nodeSha(bytes(text)));
    }
  });

  it('writes canonical JSON exactly as the chain hashes it', () => {
    const value = { b: [1, 2.5, 'é'], a: { d: null, c: true }, Z: 'x' };
    expect(page.canonical(value)).toBe(canonicalJson(value));
    expect(() => page.canonical(Number.NaN)).toThrow('A value JSON cannot hold');
    expect(() => page.canonical(undefined)).toThrow('A value JSON cannot hold');
  });

  it('accepts the chain the server writes, and names where an altered one breaks', () => {
    const log = JSON.parse(
      JSON.stringify(evidenceLog('INC-412', chain([{ v: 1 }, { v: 'Zürich' }, { v: [3] }]))),
    ) as { events: { seq: number; payload: unknown; prev_hash: string }[] };
    expect(page.checkChain(log)).toMatchObject({ ok: true, events: 3 });
    expect(page.checkChain({ ...log, events: [] })).toEqual({ ok: true, events: 0, head: null });

    const altered = structuredClone(log);
    altered.events[1]!.payload = { v: 'Zurich' };
    expect(page.checkChain(altered)).toMatchObject({
      ok: false,
      brokenAt: 2,
      reason: 'hash_mismatch',
    });
    const unlinked = structuredClone(log);
    unlinked.events[2]!.prev_hash = 'f'.repeat(64);
    expect(page.checkChain(unlinked)).toMatchObject({
      ok: false,
      brokenAt: 3,
      reason: 'broken_link',
    });
    const gap = structuredClone(log);
    gap.events.splice(1, 1);
    expect(page.checkChain(gap)).toMatchObject({ ok: false, brokenAt: 2, reason: 'sequence_gap' });
  });

  it('checks every listed file, finding a notice chosen without its folder', () => {
    const record = bytes('pdf bytes');
    const notice = bytes('notice');
    const manifest = {
      files: [
        { path: 'evidence-record.pdf', bytes: record.length, sha256: nodeSha(record) },
        { path: 'notices/n.pdf', bytes: notice.length, sha256: nodeSha(notice) },
        { path: 'decisions.json', bytes: 2, sha256: nodeSha('{}') },
        { path: 'VERIFY.txt', bytes: 1, sha256: nodeSha('a') },
      ],
    };
    const files = new Map([
      ['evidence-record.pdf', record],
      ['n.pdf', notice],
      ['VERIFY.txt', bytes('b')],
    ]);
    expect(page.checkFiles(manifest, files)).toEqual([
      { path: 'evidence-record.pdf', status: 'match' },
      { path: 'notices/n.pdf', status: 'match' },
      { path: 'decisions.json', status: 'missing' },
      { path: 'VERIFY.txt', status: 'differs' },
    ]);
  });

  it('is one self-contained page that loads nothing', () => {
    expect(VERIFY_PAGE.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(VERIFY_PAGE).toContain("default-src 'none'");
    expect(VERIFY_PAGE).not.toMatch(/\bsrc=|\bhref=|fetch\(|XMLHttpRequest|innerHTML/);
  });
});
