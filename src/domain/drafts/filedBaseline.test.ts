import { describe, expect, it } from 'vitest';
import type { Submission } from '../obligations/records';
import type { ObligationView } from '../obligations/view';
import type { DraftVersion } from './draft';
import { filedBaseline } from './filedBaseline';

const obligation = (kind: string, follows: string | null, entityId = 'e1'): ObligationView =>
  ({
    key: `${entityId}:eu-dora:${kind}`,
    entityId,
    regime: { id: 'eu-dora', version: '2026.01', name: 'DORA', shortName: 'DORA' },
    kind,
    label: kind,
    // A later report's clock runs from the filing of the one it follows.
    clocks: [
      { anchor: { event: 'awareness', at: '2026-11-14T01:00:00.000Z' } },
      ...(follows === null ? [] : [{ anchor: { event: 'submission', of: follows, at: null } }]),
    ],
  }) as unknown as ObligationView;

const INITIAL = obligation('initial', null);
const INTERMEDIATE = obligation('intermediate', 'initial');
const OTHER_ENTITY_INITIAL = obligation('initial', null, 'e2');

const version = (obligationKey: string, n: number): DraftVersion => ({
  id: `${obligationKey}#${String(n)}`,
  obligationKey,
  version: n,
  template: { id: 'eu-dora', version: '2026.01', report: 'initial' },
  fields: { '2.4': { value: `text ${String(n)}`, origin: 'person', sources: [] } },
  contentHash: 'h',
  savedBy: 'acc-1',
  savedAt: '2026-11-14T02:00:00.000Z',
});

const filed = (obligationKey: string, n: number | null, at: string): Submission => ({
  id: `s-${at}`,
  obligationKey,
  submittedAt: at,
  recordedAt: at,
  recordedBy: 'acc-1',
  channel: 'portal',
  reference: null,
  ...(n !== null && { draft: { version: n, contentHash: 'h' } }),
});

const DRAFTS = [version(INITIAL.key, 1), version(INITIAL.key, 2), version(INTERMEDIATE.key, 1)];
const ALL = [INITIAL, INTERMEDIATE, OTHER_ENTITY_INITIAL];

describe('filedBaseline', () => {
  it('compares a filed notice with the version filed last', () => {
    const submissions = [
      filed(INITIAL.key, 1, '2026-11-14T03:00:00.000Z'),
      filed(INITIAL.key, 2, '2026-11-14T04:00:00.000Z'),
    ];
    expect(filedBaseline(INITIAL, ALL, submissions, DRAFTS)).toEqual({
      obligation: INITIAL,
      version: DRAFTS[1],
      submittedAt: '2026-11-14T04:00:00.000Z',
    });
  });

  it('compares a notice not yet filed with the filed text of the notice it follows', () => {
    const submissions = [filed(INITIAL.key, 2, '2026-11-14T04:00:00.000Z')];
    expect(filedBaseline(INTERMEDIATE, ALL, submissions, DRAFTS)).toMatchObject({
      obligation: INITIAL,
      version: { version: 2 },
    });
  });

  it('has nothing to compare with before anything was filed from a draft', () => {
    expect(filedBaseline(INTERMEDIATE, ALL, [], DRAFTS)).toBeNull();
    expect(filedBaseline(INITIAL, ALL, [], DRAFTS)).toBeNull();
    // Recorded without naming a version: what was sent is not in Clockwork.
    const unnamed = [filed(INITIAL.key, null, '2026-11-14T04:00:00.000Z')];
    expect(filedBaseline(INTERMEDIATE, ALL, unnamed, DRAFTS)).toBeNull();
  });

  it('never compares with a version that is not stored, or a notice of another entity', () => {
    const missing = [filed(INITIAL.key, 9, '2026-11-14T04:00:00.000Z')];
    expect(filedBaseline(INITIAL, ALL, missing, DRAFTS)).toBeNull();
    const orphan = obligation('intermediate', 'initial', 'e3');
    const submissions = [filed(INITIAL.key, 2, '2026-11-14T04:00:00.000Z')];
    expect(filedBaseline(orphan, ALL, submissions, DRAFTS)).toBeNull();
  });
});
