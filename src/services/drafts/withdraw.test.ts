import type { InputOf } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { NotFoundError, RuleError } from '../../platform/errors';
import { approving, DORA, key, NOW, save, savedForApproval } from '../../testing/draftFixtures';

const withdrawing = (
  overrides: Partial<InputOf<'v1.drafts.withdrawApproval'>> = {},
): InputOf<'v1.drafts.withdrawApproval'> => ({
  obligationKey: DORA,
  version: 2,
  role: 'legal',
  reason: 'The member states in 2.6 are wrong.',
  idempotencyKey: key(),
  ...overrides,
});

async function approved() {
  const ready = await savedForApproval();
  await ready.service.approve('INC-412', 'acc-priya', approving(ready.hash));
  return ready;
}

describe('DraftService.withdrawApproval (F6.2 R1)', () => {
  it('takes the approval back as evidence, keeps it in the history, and the notice awaits approval again', async () => {
    const { service, incidents, events } = await approved();
    const announced = events.sent.length;
    const view = await service.withdrawApproval('INC-412', 'acc-priya', withdrawing());
    expect(incidents.applied.at(-1)?.change).toMatchObject({
      kind: 'draft_approval_withdrawn',
      withdrawal: {
        obligationKey: DORA,
        version: 2,
        role: 'legal',
        by: 'acc-priya',
        at: NOW,
        reason: 'The member states in 2.6 are wrong.',
      },
    });
    expect(events.sent.length).toBe(announced + 1);
    expect(view.selected?.approval).toMatchObject({
      approvals: [],
      withdrawals: [
        {
          version: 2,
          role: 'legal',
          by: 'acc-priya',
          at: NOW,
          reason: 'The member states in 2.6 are wrong.',
        },
      ],
      canApproveAs: ['legal'],
      blocked: null,
    });
    expect(view.obligations.find((o) => o.key === DORA)?.approval).toBe('awaiting');
  });

  it('lets only the approver withdraw, and only an approval that stands', async () => {
    const { service } = await approved();
    await expect(
      service.withdrawApproval('INC-412', 'acc-ana', withdrawing()),
    ).rejects.toBeInstanceOf(NotFoundError);
    await service.withdrawApproval('INC-412', 'acc-priya', withdrawing());
    await expect(service.withdrawApproval('INC-412', 'acc-priya', withdrawing())).rejects.toThrow(
      /no approval of version 2 as Legal Approver to withdraw/,
    );
  });

  it('answers a repeated withdrawal with the current view, recording it once', async () => {
    const { service, incidents } = await approved();
    const input = withdrawing();
    await service.withdrawApproval('INC-412', 'acc-priya', input);
    await service.withdrawApproval('INC-412', 'acc-priya', input);
    expect(
      incidents.applied.filter((r) => r.change.kind === 'draft_approval_withdrawn'),
    ).toHaveLength(1);
  });

  it('refuses once the notice is filed: the approval is part of what was filed', async () => {
    const { service, record, hash } = await approved();
    await record({
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: DORA,
        submittedAt: '2026-11-14T04:40:00.000Z',
        recordedAt: NOW,
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: null,
        draft: { version: 2, contentHash: hash },
      },
    });
    const refused = service.withdrawApproval('INC-412', 'acc-priya', withdrawing());
    await expect(refused).rejects.toBeInstanceOf(RuleError);
    await expect(refused).rejects.toThrow(/already recorded as filed/);
  });

  it('refuses to withdraw the approval of a version a newer one has replaced: it no longer applies', async () => {
    const { service } = await approved();
    await service.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 2, edits: { '2.4': 'Card authorisation failing since 01:05.' } }),
    );
    await expect(service.withdrawApproval('INC-412', 'acc-priya', withdrawing())).rejects.toThrow(
      /earlier version/,
    );
  });
});
