import { describe, expect, it } from 'vitest';
import { PermissionError } from '../../platform/errors';
import {
  DORA,
  DPO,
  ISSUE,
  completing,
  save,
  savedNotice,
  setup,
} from '../../testing/draftFixtures';

const INTERMEDIATE = 'northwind-payments:eu-dora:intermediate';

const filing = (version: number) => ({
  kind: 'submission' as const,
  submission: {
    id: `s-${String(version)}`,
    obligationKey: DORA,
    submittedAt: '2026-11-14T04:00:00.000Z',
    recordedAt: '2026-11-14T04:01:00.000Z',
    recordedBy: 'acc-tomasz',
    channel: 'portal' as const,
    reference: 'CBI-1',
    draft: { version, contentHash: 'h' },
  },
});

describe('DraftService.changes', () => {
  it('has nothing to compare with before the notice, or the one it follows, is filed', async () => {
    const { service } = await savedNotice();
    const answer = await service.changes(ISSUE.key, 'acc-tomasz', DORA);
    expect(answer).toMatchObject({ since: null, currentVersion: 2, changes: [] });
  });

  it('lists the fields changed since the version that was filed', async () => {
    const { service, record } = await savedNotice();
    await record(filing(1));
    const answer = await service.changes(ISSUE.key, 'acc-tomasz', DORA);
    expect(answer.since).toEqual({
      obligationKey: DORA,
      title: 'DORA · Initial notification',
      version: 1,
      submittedAt: '2026-11-14T04:00:00.000Z',
    });
    expect(answer.currentVersion).toBe(2);
    expect(answer.changes.length).toBeGreaterThan(0);
    // Version 2 completed the fields version 1 left empty, and kept 2.4 as it was.
    expect(answer.changes).toContainEqual(
      expect.objectContaining({ fieldId: '2.7', before: null, after: expect.anything() }),
    );
    expect(answer.changes.map((change) => change.fieldId)).not.toContain('2.4');
  });

  it('compares a later report with the filed text of the notice it follows', async () => {
    const ready = await setup();
    const first = await ready.service.save(ISSUE.key, 'acc-tomasz', save());
    await ready.service.save(
      ISSUE.key,
      'acc-tomasz',
      save({ basedOn: 1, edits: completing(first) }),
    );
    await ready.record(filing(2));
    const answer = await ready.service.changes(ISSUE.key, 'acc-tomasz', INTERMEDIATE);
    expect(answer.since).toMatchObject({ obligationKey: DORA, version: 2 });
    // Not saved yet: the intermediate report is Clockwork's fill.
    expect(answer.currentVersion).toBeNull();
    expect(answer.changes.every((change) => change.label.length > 0)).toBe(true);
  });

  it('never shows the text of a notice the caller may not draft', async () => {
    const { service } = await setup(DPO);
    await expect(service.changes(ISSUE.key, 'acc-dpo', DORA)).rejects.toBeInstanceOf(
      PermissionError,
    );
  });
});
