import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AwarenessView, Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { awarenessFor, boardClock, BOARDS, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { PANEL_COPY, TIMELINE_COPY } from '../../copy';
import { liveRows } from './model';
import { ObligationTimeline } from './ObligationTimeline';

const T = TIMELINE_COPY;
const ZONE = 'Europe/Paris';

function show(board: Board, awareness: AwarenessView | null = null, now = boardClock(board)) {
  const onSelect = vi.fn();
  const view = renderWithPlatform(
    <ObligationTimeline
      board={board}
      rows={liveRows(board, now)}
      now={now}
      zone={ZONE}
      awareness={awareness}
      onSelect={onSelect}
    />,
  );
  return { ...view, onSelect };
}

const region = () => screen.getByRole('region', { name: T.label });

describe('ObligationTimeline', () => {
  it('shows a labelled lane per entity and a named bar per dated obligation', () => {
    show(BOARDS.decided);
    const timeline = region();
    for (const name of [
      'Northwind Payments Ltd',
      'Northwind Digital Services Ltd',
      'Northwind Holdings Inc.',
      PANEL_COPY.entity.unassigned,
    ]) {
      expect(within(timeline).getByText(name)).toBeInTheDocument();
    }
    expect(
      within(timeline).getByRole('button', {
        name: `DORA · Initial notification, Northwind Payments Ltd, due ${formatDual('2026-11-14T05:44:00.000Z', ZONE)}, Due soon`,
      }),
    ).toBeInTheDocument();
    // Seven dated obligations, the manual one included; undated ones stay in the list only.
    expect(within(timeline).getAllByRole('button')).toHaveLength(7);
    expect(
      within(timeline).queryByRole('button', { name: /^DORA · Intermediate report/ }),
    ).toBeNull();
    expect(within(timeline).getByText(T.noDeadline)).toBeInTheDocument();
  });

  it('marks awareness, the first decision and now, with their times', () => {
    show(BOARDS.decided);
    const timeline = region();
    expect(
      within(timeline).getByText(
        T.markerAt(T.marker.awareness, formatDual('2026-11-14T01:12:00.000Z', ZONE)),
      ),
    ).toBeInTheDocument();
    expect(
      within(timeline).getByText(
        T.markerAt(T.marker.decision, formatDual('2026-11-14T01:44:00.000Z', ZONE)),
      ),
    ).toBeInTheDocument();
    expect(
      within(timeline).getByText(
        T.markerAt(T.marker.now, formatDual('2026-11-14T04:50:00.000Z', ZONE)),
      ),
    ).toBeInTheDocument();
    expect(
      within(timeline).getByText(T.end(formatDual('2026-11-17T01:12:00.000Z', ZONE))),
    ).toBeInTheDocument();
  });

  it('gives a single entity one lane with no lane label', () => {
    const board: Board = {
      ...BOARDS.decided,
      obligations: BOARDS.decided.obligations.filter(
        (obligation) => obligation.entityId === 'northwind-payments',
      ),
    };
    show(board);
    expect(within(region()).queryByText('Northwind Payments Ltd')).toBeNull();
    expect(within(region()).getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('pins a deadline past 30 days at the end, labelled later', () => {
    show(BOARDS.us);
    const later = within(region()).getAllByRole('button', { name: /, later than shown$/ });
    expect(later.length).toBe(4);
    expect(within(region()).getAllByText(new RegExp(` · ${T.later}$`))).toHaveLength(4);
  });

  it('moves to the row of the bar pressed', async () => {
    const { onSelect } = show(BOARDS.decided);
    await userEvent.click(
      within(region()).getByRole('button', { name: /^NIS2 · Early warning, / }),
    );
    expect(onSelect).toHaveBeenCalledWith('northwind-digital:eu-nis2:early_warning');
  });

  it('offers the earliest-sign ghosts only when the review found an earlier sign', () => {
    show(BOARDS.decided, awarenessFor(BOARDS.decided, 'consistent'));
    expect(screen.queryByRole('checkbox', { name: T.ghostToggle })).toBeNull();
  });

  it('shows and hides the ghost deadlines with the toggle', async () => {
    const view = awarenessFor(BOARDS.decided);
    show(BOARDS.decided, view);
    const toggle = screen.getByRole('checkbox', { name: T.ghostToggle });
    const ghostText = T.ghostDue(formatDual('2026-11-15T00:58:00.000Z', ZONE));
    expect(screen.queryByText(ghostText)).toBeNull();
    expect(screen.queryByText(new RegExp(T.marker.sign))).toBeNull();
    await userEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(screen.getAllByText(ghostText).length).toBeGreaterThan(0);
    expect(
      screen.getByText(T.markerAt(T.marker.sign, formatDual('2026-11-14T00:58:00.000Z', ZONE))),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('timeline-ghost')).toHaveLength(view.effects.length);
    await userEvent.click(toggle);
    expect(screen.queryByText(ghostText)).toBeNull();
    expect(screen.queryAllByTestId('timeline-ghost')).toHaveLength(0);
  });

  it('shows nothing when no obligation has a deadline', () => {
    const board: Board = {
      ...BOARDS.fresh,
      obligations: BOARDS.fresh.obligations.filter((obligation) => obligation.dueAt === null),
    };
    const { container } = show(board);
    expect(container).toBeEmptyDOMElement();
  });
});
