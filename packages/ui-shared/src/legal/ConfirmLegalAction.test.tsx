import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { ConfirmLegalAction } from './ConfirmLegalAction';

const RECORD = [
  { label: 'Regime', value: 'DORA' },
  { label: 'Outcome', value: 'Major ICT-related incident' },
];

function open(props: Partial<Parameters<typeof ConfirmLegalAction>[0]> = {}) {
  const onConfirm = vi.fn(() => Promise.resolve(null));
  const onClose = vi.fn();
  renderWithPlatform(
    <ConfirmLegalAction
      title="Record the DORA decision"
      record={RECORD}
      confirmLabel="Record decision"
      canConfirm
      onConfirm={onConfirm}
      onClose={onClose}
      {...props}
    >
      <label>
        Note
        <input type="text" />
      </label>
    </ConfirmLegalAction>,
  );
  return { onConfirm, onClose };
}

describe('ConfirmLegalAction (DESIGN.md §6)', () => {
  it('shows the record it will create and that it cannot be undone', () => {
    open();
    // It fills the Forge modal, which is the dialog; this is the form inside it.
    expect(screen.getByRole('form', { name: 'Record the DORA decision' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Record the DORA decision' }).parentElement,
    ).toHaveFocus();
    expect(screen.getByText('Major ICT-related incident')).toBeInTheDocument();
    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument();
  });

  it('confirms once, and leaves closing to the action, which hands back the new board', async () => {
    const { onConfirm, onClose } = open();
    await userEvent.click(screen.getByRole('button', { name: 'Record decision' }));
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('confirms with the Enter key, as a form does', async () => {
    const { onConfirm } = open();
    await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), '{Enter}');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the dialog open and shows a failure in words', async () => {
    const onConfirm = vi.fn(() =>
      Promise.resolve({
        code: 'VALIDATION' as const,
        message: 'This deadline changed.',
        retryable: false,
        requestId: 'r-1',
      }),
    );
    const { onClose } = open({ onConfirm });
    await userEvent.click(screen.getByRole('button', { name: 'Record decision' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This deadline changed.');
    // Beside the button that failed, so it is seen even when the form scrolls.
    expect(screen.getByRole('contentinfo')).toContainElement(alert);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cannot be confirmed until the form is complete', () => {
    open({ canConfirm: false });
    expect(screen.getByRole('button', { name: 'Record decision' })).toBeDisabled();
  });

  it('cancels without acting', async () => {
    const { onConfirm, onClose } = open();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancels on Escape, which the Forge modal around it never sees', async () => {
    const { onConfirm, onClose } = open();
    await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), '{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
