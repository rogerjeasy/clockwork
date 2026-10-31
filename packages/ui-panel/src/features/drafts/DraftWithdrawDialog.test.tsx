import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createFakePlatform, DRAFTS, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { DRAFTS_COPY } from '../../copy';
import DraftWithdrawDialog from './DraftWithdrawDialog';

const W = DRAFTS_COPY.withdraw;

describe('DraftWithdrawDialog (F6.2 R1)', () => {
  it('needs a reason, then withdraws the approval of the version shown', async () => {
    const withdraw = vi.fn(() => ({ ok: true as const, data: DRAFTS.withdrawn }));
    const onDone = vi.fn();
    renderWithPlatform(
      <DraftWithdrawDialog view={DRAFTS.approved} role="legal" onClose={vi.fn()} onDone={onDone} />,
      createFakePlatform({ handlers: { 'v1.drafts.withdrawApproval': withdraw } }),
    );
    const dialog = await screen.findByRole('form', { name: W.title });
    const confirm = within(dialog).getByRole('button', { name: W.confirm });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(W.reason), 'Spain is missing from 2.6.');
    await userEvent.click(confirm);
    expect(withdraw).toHaveBeenCalledWith({
      obligationKey: 'northwind-payments:eu-dora:initial',
      version: 1,
      role: 'legal',
      reason: 'Spain is missing from 2.6.',
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(onDone).toHaveBeenCalledWith(DRAFTS.withdrawn, W.done(1));
  });
});
