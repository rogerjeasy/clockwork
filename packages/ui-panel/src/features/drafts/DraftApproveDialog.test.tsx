import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createFakePlatform,
  DRAFTS,
  renderWithPlatform,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { DRAFTS_COPY } from '../../copy';
import DraftApproveDialog from './DraftApproveDialog';

const A = DRAFTS_COPY.approve;
const DORA = 'northwind-payments:eu-dora:initial';
const noChanges = { 'v1.drafts.compare': () => ({ ok: true as const, data: { changes: [] } }) };

function show(view = DRAFTS.reviewable, handlers: FakeHandlers = {}, waiveFourEyes = false) {
  const onDone = vi.fn();
  renderWithPlatform(
    <DraftApproveDialog
      view={view}
      onClose={vi.fn()}
      onDone={onDone}
      waiveFourEyes={waiveFourEyes}
    />,
    createFakePlatform({ handlers: { ...noChanges, ...handlers } }),
  );
  return { onDone };
}

describe('DraftApproveDialog (DESIGN.md S6, F6 A7)', () => {
  it('shows the version, its hash, the checklist and every field read-only', async () => {
    show();
    const dialog = await screen.findByRole('form', { name: A.title });
    const hash = DRAFTS.reviewable.selected?.version?.contentHash ?? '';
    expect(within(dialog).getAllByText(new RegExp(hash.slice(0, 12))).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('heading', { name: A.checklist })).toBeInTheDocument();
    const fields = within(dialog).getByRole('list', { name: A.fields });
    expect(within(fields).getByText(/^2\.4 /)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /^Edit / })).toBeNull();
    expect(within(dialog).getByText(A.firstVersion)).toBeInTheDocument();
  });

  it('cannot be confirmed until the approver attests to the review', async () => {
    show();
    const dialog = await screen.findByRole('form', { name: A.title });
    const confirm = within(dialog).getByRole('button', { name: A.confirm('Legal Approver') });
    expect(confirm).toBeDisabled();
    await userEvent.click(within(dialog).getByLabelText(A.attest));
    expect(confirm).toBeEnabled();
  });

  it('approves the version and hash shown, in the role offered, with the comment', async () => {
    const approve = vi.fn(() => ({ ok: true as const, data: DRAFTS.approved }));
    const { onDone } = show(DRAFTS.reviewable, { 'v1.drafts.approve': approve });
    const dialog = await screen.findByRole('form', { name: A.title });
    await userEvent.click(within(dialog).getByLabelText(A.attest));
    await userEvent.type(within(dialog).getByLabelText(A.comment), 'Checked against the form.');
    await userEvent.click(
      within(dialog).getByRole('button', { name: A.confirm('Legal Approver') }),
    );
    expect(approve).toHaveBeenCalledWith({
      obligationKey: DORA,
      version: 1,
      contentHash: DRAFTS.reviewable.selected?.version?.contentHash,
      role: 'legal',
      attested: true,
      comment: 'Checked against the form.',
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(onDone).toHaveBeenCalledWith(DRAFTS.approved, A.done(1, 'Legal Approver'));
  });

  it('asks which role when the approver may approve as more than one', async () => {
    const selected = DRAFTS.reviewable.selected;
    if (!selected?.approval) throw new Error('the fixture has an approval');
    const twoRoles = {
      ...DRAFTS.reviewable,
      selected: {
        ...selected,
        approval: {
          ...selected.approval,
          required: ['legal' as const, 'compliance' as const],
          canApproveAs: ['legal' as const, 'compliance' as const],
        },
      },
    };
    const approve = vi.fn(() => ({ ok: true as const, data: DRAFTS.approved }));
    show(twoRoles, { 'v1.drafts.approve': approve });
    const dialog = await screen.findByRole('form', { name: A.title });
    await userEvent.click(within(dialog).getByLabelText('Compliance Owner'));
    await userEvent.click(within(dialog).getByLabelText(A.attest));
    await userEvent.click(
      within(dialog).getByRole('button', { name: A.confirm('Compliance Owner') }),
    );
    expect(approve).toHaveBeenCalledWith(expect.objectContaining({ role: 'compliance' }));
  });

  it('shows what changed since the approved version a newer one replaced', async () => {
    const compare = vi.fn(() => ({
      ok: true as const,
      data: {
        changes: [
          { fieldId: '2.10', label: 'Other information', before: null, after: 'Recovered.' },
        ],
      },
    }));
    show(DRAFTS.replaced, { 'v1.drafts.compare': compare });
    const dialog = await screen.findByRole('form', { name: A.title });
    expect(
      within(dialog).getByRole('heading', { name: A.changesSinceApproved(1, 'Priya Varga') }),
    ).toBeInTheDocument();
    expect(await within(dialog).findByText('After: Recovered.')).toBeInTheDocument();
    expect(compare).toHaveBeenCalledWith({ obligationKey: DORA, from: 1, to: 2 });
  });

  it('keeps the form and says why when the approval is refused', async () => {
    show(DRAFTS.reviewable, {
      'v1.drafts.approve': () => ({
        ok: false as const,
        error: {
          code: 'RULE',
          message:
            'Someone saved a newer version of this notice. Review it, then approve that version.',
          retryable: false,
          requestId: 'r1',
        },
      }),
    });
    const dialog = await screen.findByRole('form', { name: A.title });
    await userEvent.click(within(dialog).getByLabelText(A.attest));
    await userEvent.click(
      within(dialog).getByRole('button', { name: A.confirm('Legal Approver') }),
    );
    expect(await within(dialog).findByText(/newer version of this notice/)).toBeInTheDocument();
  });

  it('says there is nothing to approve, with a way out, when the notice changed since it opened', async () => {
    const onClose = vi.fn();
    renderWithPlatform(
      <DraftApproveDialog view={DRAFTS.ready} onClose={onClose} onDone={vi.fn()} />,
      createFakePlatform({ handlers: noChanges }),
    );
    expect(await screen.findByText(A.nothing)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: A.close }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('approves the author’s own text on the demo with four-eyes waived, and says so (ADR-52)', async () => {
    const approve = vi.fn(() => ({ ok: true as const, data: DRAFTS.waived }));
    const { onDone } = show(DRAFTS.waivable, { 'v1.drafts.approve': approve }, true);
    const dialog = await screen.findByRole('form', { name: A.title });
    expect(within(dialog).getByText(A.waivedNote)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText(A.attest));
    await userEvent.click(
      within(dialog).getByRole('button', { name: A.confirm('Legal Approver') }),
    );
    expect(approve).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'legal', waiveFourEyes: true }),
    );
    expect(onDone).toHaveBeenCalledWith(DRAFTS.waived, A.doneWaived(1, 'Legal Approver'));
  });
});
