import { describe, expect, it } from 'vitest';
import { contracts } from './registry';

const KEY = '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e1f';
const HASH = 'a'.repeat(64);
const entry = {
  seq: 1,
  at: '2026-11-14T01:44:00.000Z',
  type: 'decision.recorded',
  category: 'decision',
  actor: 'acc-tomasz',
  title: 'DORA: Major ICT-related incident',
  details: [
    { kind: 'text', label: 'Decision', text: 'Classification' },
    { kind: 'instant', label: 'Sent', at: '2026-11-14T05:40:00.000Z' },
    { kind: 'people', label: 'Asked', accountIds: ['acc-priya'] },
    { kind: 'hash', label: 'Facts hash', hash: HASH },
  ],
  hash: HASH,
  prevHash: '0'.repeat(64),
  data: '{"kind":"decision"}',
};
const view = {
  generatedAt: '2026-11-14T06:00:00.000Z',
  issueKey: 'INC-412',
  entries: [entry],
  omitted: 0,
  head: { seq: 1, hash: HASH },
  people: [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
  degraded: [],
  can: { exportPack: true },
};

describe('v1.evidence.get', () => {
  const { input, output } = contracts['v1.evidence.get'];

  it('takes nothing: the incident comes from the panel’s context', () => {
    expect(input.parse({})).toEqual({});
    expect(input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('answers with the timeline, oldest first, and what the caller may do with it', () => {
    expect(output.parse(view)).toEqual(view);
    expect(output.parse({ ...view, entries: [], head: null }).head).toBeNull();
    expect(output.parse({ ...view, entries: [{ ...entry, actor: null }] }).entries[0]?.actor).toBe(
      null,
    );
  });

  it('may say where the Confluence record stands, and older readers do without it', () => {
    const record = {
      status: 'ready',
      url: 'https://northwind.atlassian.net/wiki/x',
      syncedAt: view.generatedAt,
    };
    expect(output.parse({ ...view, record }).record).toEqual(record);
    expect(output.parse(view).record).toBeUndefined();
    expect(output.safeParse({ ...view, record: { ...record, status: 'stale' } }).success).toBe(
      false,
    );
  });

  it('refuses a category or detail it does not know, and an empty hash', () => {
    expect(output.safeParse({ ...view, entries: [{ ...entry, category: 'misc' }] }).success).toBe(
      false,
    );
    expect(
      output.safeParse({ ...view, entries: [{ ...entry, details: [{ kind: 'link' }] }] }).success,
    ).toBe(false);
    expect(output.safeParse({ ...view, entries: [{ ...entry, hash: '' }] }).success).toBe(false);
    // A damaged hash is still shown: verification is what reports it (F7 V7).
    expect(output.safeParse({ ...view, entries: [{ ...entry, hash: 'xyz' }] }).success).toBe(true);
  });
});

describe('v1.evidence.verify', () => {
  const { input, output } = contracts['v1.evidence.verify'];
  const at = '2026-11-14T06:00:00.000Z';

  it('says whether the chain is intact, and where it breaks', () => {
    expect(input.parse({})).toEqual({});
    expect(output.parse({ status: 'empty', verifiedAt: at })).toEqual({
      status: 'empty',
      verifiedAt: at,
    });
    const valid = { status: 'valid', events: 8, headHash: HASH, verifiedAt: at };
    expect(output.parse(valid)).toEqual(valid);
    const broken = {
      status: 'broken',
      events: 8,
      brokenAt: 3,
      reason: 'hash_mismatch',
      verifiedAt: at,
    };
    expect(output.parse(broken)).toEqual(broken);
    expect(output.safeParse({ ...broken, reason: 'odd' }).success).toBe(false);
  });
});

describe('v1.evidence.exportPack', () => {
  const { input, output } = contracts['v1.evidence.exportPack'];

  it('takes an idempotency key and answers with the ZIP as base64', () => {
    expect(input.parse({ idempotencyKey: KEY })).toEqual({ idempotencyKey: KEY });
    expect(input.safeParse({}).success).toBe(false);
    const pack = {
      filename: 'INC-412-evidence-pack.zip',
      mediaType: 'application/zip',
      base64: 'UEsDBA==',
      files: 7,
    };
    expect(output.parse(pack)).toEqual(pack);
    expect(output.safeParse({ ...pack, mediaType: 'application/pdf' }).success).toBe(false);
  });
});

describe('v1.evidence.syncRecord', () => {
  const { input, output } = contracts['v1.evidence.syncRecord'];

  it('takes nothing and says the update is on its way', () => {
    expect(input.parse({})).toEqual({});
    expect(input.safeParse({ issueId: '1' }).success).toBe(false);
    expect(output.parse({ scheduled: true })).toEqual({ scheduled: true });
  });
});
