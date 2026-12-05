import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DRILL_COPY } from '@clockwork/shared';
import { COPY } from '@clockwork/ui-shared';
import { BOARDS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { PANEL_COPY } from './copy';
import { showPanel } from './testing/showPanel';

// BOARDS.drill: a DORA drill at 60×, started 01:12 UTC; the fake clock reads
// 01:16 real, which is 05:12 on the drill's timeline. DORA is due 07:12 virtual.
describe('issue panel: a drill (F10, ADR-39)', () => {
  it('says it is a drill, and how fast its clocks run', async () => {
    showPanel(BOARDS.drill);
    expect(await screen.findByText(COPY.drill.banner('DORA payments outage'))).toBeVisible();
    expect(screen.getByText(COPY.drill.running(60))).toBeVisible();
  });

  it('counts down on the drill’s virtual clock, not the real one', async () => {
    showPanel(BOARDS.drill);
    // 2 h of virtual time left; on the real clock it would be almost 6 h.
    expect(
      await screen.findByText(/^Next: DORA · Initial notification \(CBI\) · 2h( 0m)? left$/),
    ).toBeVisible();
  });

  it('pre-fills a submission with the drill’s virtual time, inside its own modal', async () => {
    showPanel(BOARDS.drill);
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    await userEvent.click(
      within(row).getByRole('button', { name: PANEL_COPY.actions.recordSubmission }),
    );
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.submission.title });
    // 05:12 UTC on the drill's timeline, shown in the viewer's zone (CET); real time is 01:16.
    expect(within(dialog).getByText('2026-11-14 06:12 CET (05:12 UTC)')).toBeInTheDocument();
  });

  it('leaves a real incident on real time, with no drill mark', async () => {
    showPanel(BOARDS.decided);
    expect(
      await screen.findByText('Next: DORA · Initial notification (CBI) · 54m left'),
    ).toBeVisible();
    expect(screen.queryByText(DRILL_COPY.marker, { exact: false })).toBeNull();
  });
});
