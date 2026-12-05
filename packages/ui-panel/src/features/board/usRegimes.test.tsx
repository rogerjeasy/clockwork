import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Board } from '@clockwork/shared';
import { COPY } from '@clockwork/ui-shared';
import { BOARDS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { PANEL_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';

// The Clock Board with the US regimes (ADR-41): a regime awaiting its final
// rule, a clock anchored on a dated event, and one counted from the year end.

async function explain(name: string) {
  const row = await screen.findByRole('article', { name });
  await userEvent.click(within(row).getByRole('button', { name: PANEL_COPY.actions.explain }));
  return row;
}

describe('issue panel: the US regimes (ADR-41)', () => {
  it('lists CIRCIA as awaiting its final rule, with no date', async () => {
    showPanel(BOARDS.us);
    const list = await screen.findByRole('region', { name: PANEL_COPY.title });
    await userEvent.click(
      within(list).getByRole('button', { name: /^Show \d+ waiting or closed$/ }),
    );
    const circia = within(list).getByRole('article', {
      name: 'CIRCIA · US CIRCIA covered cyber incident and ransom payment reports',
    });
    expect(within(circia).getByText(COPY.regime.pending)).toBeInTheDocument();
  });

  it('explains a payment notice from the time the payment was made, not when it was recorded', async () => {
    showPanel(BOARDS.usPayment);
    const row = await explain('NYDFS ransom · Notice of extortion payment');
    expect(
      within(row).getByText(
        /^Starts at .*, the time stated in the decision “Extortion payment made” by Tomasz Nowak, recorded /,
      ),
    ).toBeInTheDocument();
  });

  it('explains the HIPAA annual log from the end of the calendar year', async () => {
    showPanel(BOARDS.usPayment);
    const row = await explain('HIPAA · Annual notice to HHS of breaches under 500');
    expect(
      within(row).getByText(/^End of the calendar year in America\/New_York, Thu 2026-12-31/),
    ).toBeInTheDocument();
  });

  it('says when an oral law-enforcement delay ends by itself, and offers the written statement (164.412)', async () => {
    const key = 'northwind-holdings:us-hipaa:individuals';
    const board: Board = {
      ...BOARDS.usPayment,
      obligations: BOARDS.usPayment.obligations.map((o) =>
        o.key === key
          ? {
              ...o,
              state: 'paused',
              adjustments: {
                ...o.adjustments,
                activePause: {
                  pausedAt: '2026-11-24T18:00:00.000Z',
                  reason: 'FBI request',
                  statement: 'oral',
                  endsAt: '2026-12-24T18:00:00.000Z',
                },
              },
            }
          : o,
      ),
    };
    showPanel(board);
    const row = await screen.findByRole('article', {
      name: 'HIPAA · Notice to affected individuals',
    });
    expect(
      within(row).getByText(/^Paused since .*; runs again 2026-12-24 19:00 CET/),
    ).toBeVisible();
    expect(
      within(row).getByRole('button', { name: PANEL_COPY.actions.writtenStatement }),
    ).toBeVisible();
    expect(within(row).getByRole('button', { name: PANEL_COPY.actions.resume })).toBeVisible();
  });
});
