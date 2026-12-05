import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Board } from '@clockwork/shared';
import { BOARDS, createFakePlatform, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { PANEL_COPY } from '../../../copy';
import RecordDecisionDialog from './RecordDecisionDialog';

// Recording a dated event, the NYDFS extortion payment (ADR-41): the person
// states when it happened, and the clocks count from that time.

const D = PANEL_COPY.dialog.decision;
const QUESTION = 'When was the payment made?';
const ok = (data: Board) => ({ ok: true as const, data });

function open(record = vi.fn(() => ok(BOARDS.usPayment))) {
  renderWithPlatform(
    <RecordDecisionDialog
      board={BOARDS.us}
      regimeId="us-nydfs-500-17c"
      onClose={vi.fn()}
      onDone={vi.fn()}
    />,
    createFakePlatform({
      now: Date.parse(BOARDS.us.generatedAt),
      handlers: { 'v1.decisions.record': record },
    }),
  );
  return record;
}

async function choosePayment() {
  const dialog = await screen.findByRole('form', { name: D.title });
  await userEvent.click(within(dialog).getByLabelText('Extortion payment made'));
  await userEvent.type(within(dialog).getByLabelText(D.rationale), 'Approved by the board.');
  const time = within(dialog).getByLabelText(PANEL_COPY.dialog.time('CET, Europe/Paris'));
  return { dialog, time };
}

describe('RecordDecisionDialog for a dated event (ADR-41)', () => {
  it('asks when the payment was made and records that time', async () => {
    const record = open();
    const { dialog, time } = await choosePayment();
    expect(within(dialog).getByRole('group', { name: QUESTION })).toBeVisible();
    // Awareness was 15:00 CET; the payment was made at 16:20 CET.
    await userEvent.clear(time);
    await userEvent.type(time, '16:20{Enter}');
    await userEvent.click(within(dialog).getByRole('button', { name: D.confirm }));
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        regimeId: 'us-nydfs-500-17c',
        outcome: 'payment_made',
        occurredAt: '2026-11-24T15:20:00.000Z',
      }),
    );
  });

  it('refuses a time in the future or before awareness, and says why', async () => {
    open();
    const { dialog, time } = await choosePayment();
    await userEvent.clear(time);
    await userEvent.type(time, '23:00{Enter}');
    expect(time).toHaveAccessibleDescription(expect.stringContaining(D.eventFuture));
    expect(within(dialog).getByRole('button', { name: D.confirm })).toBeDisabled();
    await userEvent.clear(time);
    await userEvent.type(time, '14:00{Enter}');
    expect(time).toHaveAccessibleDescription(expect.stringContaining(D.eventEarly));
    expect(within(dialog).getByRole('button', { name: D.confirm })).toBeDisabled();
  });

  it('asks no time when the payment is withdrawn as recorded in error', async () => {
    const record = open();
    const dialog = await screen.findByRole('form', { name: D.title });
    await userEvent.click(
      within(dialog).getByLabelText('No extortion payment was made (recorded in error)'),
    );
    expect(within(dialog).queryByRole('group', { name: QUESTION })).toBeNull();
    await userEvent.type(
      within(dialog).getByLabelText(D.rationale),
      'Entered on the wrong incident.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: D.confirm }));
    expect(record).toHaveBeenCalledWith(
      expect.not.objectContaining({ occurredAt: expect.anything() }),
    );
  });
});
