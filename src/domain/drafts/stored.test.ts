import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../evidence/changes';
import type { DraftVersion } from './draft';
import { draftsOf, latestDraft } from './stored';

const version = (
  n: number,
  obligationKey = 'northwind-payments:eu-dora:initial',
): DraftVersion => ({
  id: `d${String(n)}`,
  obligationKey,
  version: n,
  template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
  fields: { '2.4': { value: `Description v${String(n)}`, origin: 'person', sources: [] } },
  contentHash: String(n).repeat(64),
  savedBy: 'acc-tomasz',
  savedAt: '2026-11-14T02:00:00.000Z',
});

describe('draftsOf (F5 D4)', () => {
  it('reads every saved version, oldest first, and ignores other changes', () => {
    const changes: RecordChange[] = [
      { kind: 'draft', draft: version(1) },
      { kind: 'resume', pauseId: 'p', obligationKey: 'k', resumedAt: '2026-11-14T03:00:00.000Z' },
      { kind: 'draft', draft: version(2) },
    ];
    expect(draftsOf(changes).map((d) => d.version)).toEqual([1, 2]);
  });
});

describe('latestDraft', () => {
  it('finds an obligation’s latest version, or none', () => {
    const drafts = [version(1), version(1, 'other'), version(2)];
    expect(latestDraft(drafts, 'northwind-payments:eu-dora:initial')?.version).toBe(2);
    expect(latestDraft(drafts, 'missing')).toBeNull();
  });
});
