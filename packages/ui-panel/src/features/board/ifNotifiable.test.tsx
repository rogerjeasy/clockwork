import { screen, within } from '@testing-library/react';
import { BOARDS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { PANEL_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';

// An undecided obligation's backstop runs from awareness and governs only if
// the incident is notifiable. Once it passes, the state is Overdue, which is
// legally fair; the words say "if notifiable" in the headline itself, so a
// demo opened a day later reads as a decision to make, not an error (8 Dec 2026).
describe('a passed backstop on an undecided obligation', () => {
  it('reads "Overdue if notifiable" on its row, with no separate qualifier', async () => {
    showPanel(BOARDS.sec);
    const row = await screen.findByRole('article', { name: 'NIS2 · Early warning' });
    expect(within(row).getByText(/^Overdue if notifiable: \d+d \d+h$/)).toBeInTheDocument();
    expect(within(row).queryByText(/Overdue by/)).toBeNull();
    expect(within(row).queryByText(/ · if notifiable$/)).toBeNull();
  });

  it('leads the summary with the decision to make, overdue if notifiable', async () => {
    showPanel(BOARDS.sec);
    const strip = await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    expect(
      within(strip).getByText(/^Next: decide .+ — overdue if notifiable$/),
    ).toBeInTheDocument();
    expect(within(strip).queryByText(/Overdue by/)).toBeNull();
  });
});
