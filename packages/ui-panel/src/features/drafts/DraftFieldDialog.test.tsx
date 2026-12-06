import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftFieldView, DraftsView, InputOf } from '@clockwork/shared';
import { createFakePlatform, DRAFTS, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { DRAFTS_COPY, PANEL_COPY } from '../../copy';
import DraftFieldDialog from './DraftFieldDialog';

const D = DRAFTS_COPY.dialog;

/** The fresh DORA draft with one field changed, as a fixture would hold it. */
function viewWith(fieldId: string, patch: Partial<DraftFieldView> = {}): DraftsView {
  const selected = DRAFTS.fresh.selected;
  if (!selected) throw new Error('the fixture has a selected notice');
  return {
    ...DRAFTS.fresh,
    selected: {
      ...selected,
      fields: selected.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
    },
  };
}

async function edit(view: DraftsView, fieldId: string) {
  const saved = vi.fn<(payload: unknown) => { ok: true; data: DraftsView }>(() => ({
    ok: true,
    data: DRAFTS.saved,
  }));
  const onDone = vi.fn();
  renderWithPlatform(
    <DraftFieldDialog view={view} fieldId={fieldId} onClose={vi.fn()} onDone={onDone} />,
    createFakePlatform({ handlers: { 'v1.drafts.save': saved } }),
    { timezone: 'Europe/Paris', locale: 'de-DE' },
  );
  const dialog = await screen.findByRole('form', {
    name: new RegExp(`^${fieldId.replace('.', '\\.')} `),
  });
  const confirm = () => userEvent.click(within(dialog).getByRole('button', { name: D.confirm }));
  const edits = () => (saved.mock.calls[0]?.[0] as InputOf<'v1.drafts.save'> | undefined)?.edits;
  return { dialog, confirm, edits, onDone };
}

describe('DraftFieldDialog: each kind of field (F5 D8)', () => {
  it('picks one choice by its label and saves its code', async () => {
    const { dialog, confirm, edits } = await edit(DRAFTS.fresh, '2.7');
    await userEvent.click(within(dialog).getByLabelText('IT Security'));
    await confirm();
    expect(edits()).toEqual({ '2.7': 'it_security' });
  });

  it('answers yes or no', async () => {
    const { dialog, confirm, edits } = await edit(DRAFTS.fresh, '2.9');
    await userEvent.click(within(dialog).getByLabelText(DRAFTS_COPY.field.no));
    await confirm();
    expect(edits()).toEqual({ '2.9': false });
  });

  it('ticks several choices, starting from what is filled', async () => {
    const { dialog, confirm, edits } = await edit(DRAFTS.fresh, '2.5');
    expect(within(dialog).getByLabelText('geographical spread')).toBeChecked();
    await userEvent.click(within(dialog).getByLabelText('geographical spread'));
    await userEvent.click(within(dialog).getByLabelText('economic impact'));
    await confirm();
    expect(edits()).toEqual({
      '2.5': ['duration_and_service_downtime', 'critical_services_affected', 'economic_impact'],
    });
  });

  it('reads a number in the reader’s own format ("2.500" is two and a half thousand in German)', async () => {
    const { dialog, confirm, edits } = await edit(DRAFTS.fresh, '3.6');
    await userEvent.type(within(dialog).getByLabelText(D.number), '2.500');
    await confirm();
    expect(edits()).toEqual({ '3.6': 2500 });
  });

  it('opens a number in the reader’s own format, so correcting it never multiplies it', async () => {
    const view = viewWith('3.6', { value: 2.555 });
    const { dialog, confirm, edits } = await edit(view, '3.6');
    const input = within(dialog).getByLabelText(D.number);
    expect(input).toHaveValue('2,555');
    await userEvent.clear(input);
    await userEvent.type(input, '2,556');
    await confirm();
    expect(edits()).toEqual({ '3.6': 2.556 });
  });

  it('takes a time in the reader’s zone and saves it in UTC', async () => {
    const view = viewWith('3.2', { value: '2026-11-14T00:05:00.000Z' });
    const { dialog, confirm, edits } = await edit(view, '3.2');
    const time = within(dialog).getByLabelText(PANEL_COPY.dialog.time('CET, Europe/Paris'));
    // 00:05 UTC opens as 01:05 in Paris; the date carries over, so only the time changes.
    await userEvent.clear(time);
    await userEvent.type(time, '01:30{Enter}');
    await confirm();
    expect(edits()).toEqual({ '3.2': '2026-11-14T00:30:00.000Z' });
  });

  it('goes back to Clockwork’s value after a person’s edit', async () => {
    const view = viewWith('2.6', { value: ['IE'], origin: 'edited' });
    const { dialog, confirm, edits } = await edit(view, '2.6');
    await userEvent.click(within(dialog).getByLabelText(D.useFilledPlain));
    await confirm();
    expect(edits()).toEqual({ '2.6': null });
  });

  it('keeps the form and shows why when the save is refused', async () => {
    const view = viewWith('1.15');
    renderWithPlatform(
      <DraftFieldDialog view={view} fieldId="1.15" onClose={vi.fn()} onDone={vi.fn()} />,
      createFakePlatform({
        handlers: {
          'v1.drafts.save': () => ({
            ok: false as const,
            error: {
              code: 'RULE',
              message: 'Someone saved a newer version.',
              retryable: false,
              requestId: 'r',
            },
          }),
        },
      }),
    );
    const dialog = await screen.findByRole('form', { name: /^1\.15 / });
    // 1.15 starts from the profile's reporting currency; the person changes it.
    await userEvent.clear(within(dialog).getByLabelText(D.value));
    await userEvent.type(within(dialog).getByLabelText(D.value), 'GBP');
    await userEvent.click(within(dialog).getByRole('button', { name: D.confirm }));
    expect(await within(dialog).findByText('Someone saved a newer version.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(D.value)).toHaveValue('GBP');
  });
});
