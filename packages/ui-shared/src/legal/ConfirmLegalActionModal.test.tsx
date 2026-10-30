import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { ConfirmLegalActionModal } from './ConfirmLegalActionModal';

const RECORD = [
  { label: 'Regime', value: 'DORA' },
  { label: 'Outcome', value: 'Major ICT-related incident' },
];

function open(props: Partial<Parameters<typeof ConfirmLegalActionModal>[0]> = {}) {
  const onConfirm = vi.fn(() => Promise.resolve(null));
  const onClose = vi.fn();
  renderWithPlatform(
    <ConfirmLegalActionModal
      title="Record the DORA decision"
      record={RECORD}
      confirmLabel="Record decision"
      canConfirm
      onConfirm={onConfirm}
      onClose={onClose}
      {...props}
    />,
  );
  return { onConfirm, onClose };
}

describe('ConfirmLegalActionModal (DESIGN.md §6)', () => {
  it('shows the record it will create and that it cannot be undone', () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Record the DORA decision' })).toBeInTheDocument();
    expect(screen.getByText('Major ICT-related incident')).toBeInTheDocument();
    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument();
  });

  it('confirms once and closes when the action succeeds', async () => {
    const { onConfirm, onClose } = open();
    await userEvent.click(screen.getByRole('button', { name: 'Record decision' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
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
    expect(await screen.findByText('This deadline changed.')).toBeInTheDocument();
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
});
