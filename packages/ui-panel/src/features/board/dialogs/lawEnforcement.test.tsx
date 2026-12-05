import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Board, BoardObligation } from '@clockwork/shared';
import { BOARDS, createFakePlatform, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { PANEL_COPY } from '../../../copy';
import PauseDialog from './PauseDialog';

// A law-enforcement delay of HIPAA notices (45 CFR 164.412, ADR-41): the
// statement it rests on, the period a written one gives, and every notice of
// the breach paused together.

const P = PANEL_COPY.dialog.pause;
const INDIVIDUALS = 'northwind-holdings:us-hipaa:individuals';
const ANNUAL = 'northwind-holdings:us-hipaa:hhs_annual';
const ok = (data: Board) => ({ ok: true as const, data });

const pausedBoard = (statement: 'oral' | 'written'): Board => ({
  ...BOARDS.usPayment,
  obligations: BOARDS.usPayment.obligations.map((o): BoardObligation =>
    o.key === INDIVIDUALS || o.key === ANNUAL
      ? {
          ...o,
          state: 'paused',
          adjustments: {
            ...o.adjustments,
            activePause: {
              pausedAt: '2026-11-24T18:00:00.000Z',
              reason: 'FBI request',
              statement,
              endsAt: '2026-12-24T18:00:00.000Z',
            },
          },
        }
      : o,
  ),
});

function open(board: Board, resume: boolean, handlers: Record<string, ReturnType<typeof vi.fn>>) {
  renderWithPlatform(
    <PauseDialog
      board={board}
      obligationKey={INDIVIDUALS}
      resume={resume}
      onClose={vi.fn()}
      onDone={vi.fn()}
    />,
    createFakePlatform({ now: Date.parse(BOARDS.usPayment.generatedAt), handlers }),
  );
}

describe('PauseDialog for a law-enforcement delay (164.412)', () => {
  it('asks which statement the delay rests on and pauses every running notice together', async () => {
    const pause = vi.fn(() => ok(BOARDS.usPayment));
    open(BOARDS.usPayment, false, { 'v1.clocks.pause': pause });
    const dialog = await screen.findByRole('form', { name: P.title });
    await userEvent.type(within(dialog).getByLabelText(P.reason), 'FBI field office request');
    const confirm = within(dialog).getByRole('button', { name: P.confirm });
    expect(confirm).toBeDisabled();
    expect(within(dialog).getByRole('group', { name: P.statement })).toBeVisible();
    await userEvent.click(within(dialog).getByLabelText(P.oral));
    expect(within(dialog).getByText(P.oralHelp(30))).toBeVisible();
    const together = within(dialog).getByRole('checkbox', { name: P.together(1) });
    expect(together).toBeChecked();
    // Named under the checkbox and in the record the person confirms.
    expect(within(dialog).getAllByText(/Annual notice to HHS/)).toHaveLength(2);
    await userEvent.click(confirm);
    expect(pause).toHaveBeenCalledWith(
      expect.objectContaining({ obligationKey: INDIVIDUALS, statement: 'oral', together: true }),
    );
  });

  it('needs the end of the period a written statement gives', async () => {
    const pause = vi.fn(() => ok(BOARDS.usPayment));
    open(BOARDS.usPayment, false, { 'v1.clocks.pause': pause });
    const dialog = await screen.findByRole('form', { name: P.title });
    await userEvent.type(within(dialog).getByLabelText(P.reason), 'FBI letter');
    await userEvent.click(within(dialog).getByLabelText(P.written));
    const confirm = within(dialog).getByRole('button', { name: P.confirm });
    expect(within(dialog).getByRole('group', { name: P.until })).toBeVisible();
    expect(confirm).toBeDisabled();
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.date),
      '20/01/2027{Enter}',
    );
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.time('CET, Europe/Paris')),
      '17:00{Enter}',
    );
    await userEvent.click(within(dialog).getByRole('checkbox', { name: P.together(1) }));
    await userEvent.click(confirm);
    expect(pause).toHaveBeenCalledWith(
      expect.objectContaining({
        statement: 'written',
        until: '2027-01-20T16:00:00.000Z',
        together: false,
      }),
    );
  });

  it('records a written statement over an oral delay, which would otherwise end by itself', async () => {
    const pause = vi.fn(() => ok(BOARDS.usPayment));
    open(pausedBoard('oral'), false, { 'v1.clocks.pause': pause });
    const dialog = await screen.findByRole('form', { name: P.writtenTitle });
    expect(within(dialog).queryByRole('group', { name: P.statement })).toBeNull();
    expect(within(dialog).getByRole('group', { name: P.until })).toBeVisible();
  });

  it('resumes the other paused notices of the breach with it', async () => {
    const resume = vi.fn(() => ok(BOARDS.usPayment));
    open(pausedBoard('written'), true, { 'v1.clocks.resume': resume });
    const dialog = await screen.findByRole('form', { name: P.resumeTitle });
    expect(within(dialog).getByRole('checkbox', { name: P.resumeTogether(1) })).toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: P.resumeConfirm }));
    expect(resume).toHaveBeenCalledWith(
      expect.objectContaining({ obligationKey: INDIVIDUALS, together: true }),
    );
  });
});
