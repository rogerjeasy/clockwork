import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DataTable, type DataColumn } from './DataTable';

interface Deadline {
  readonly id: string;
  readonly incident: string;
  readonly due: string;
}

const COLUMNS: readonly DataColumn<Deadline>[] = [
  { key: 'incident', label: 'Incident', render: (d) => d.incident },
  { key: 'due', label: 'Due', render: (d) => d.due },
];
const ITEMS: readonly Deadline[] = [
  { id: 'a', incident: 'INC-412', due: '05:44' },
  { id: 'b', incident: 'INC-398', due: 'Wed 13:10' },
];

const table = (items = ITEMS) =>
  render(
    <DataTable
      label="Obligations"
      columns={COLUMNS}
      items={items}
      itemKey={(d) => d.id}
      cardLabel={(d) => d.incident}
      empty={<p>Nothing open</p>}
    />,
  );

describe('DataTable (docs/standards/ui.md)', () => {
  it('shows a labelled table with a header per column and a row per item', () => {
    table();
    const grid = screen.getByRole('table', { name: 'Obligations' });
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Incident', 'Due']);
    expect(within(grid).getByText('INC-398')).toBeInTheDocument();
  });

  it('also lays every item out as a card, each value under its column’s label', () => {
    table();
    const cards = screen.getByRole('list', { name: 'Obligations' });
    const card = within(cards).getByRole('listitem', { name: 'INC-412' });
    expect(within(card).getByText('Due')).toBeInTheDocument();
    expect(within(card).getByText('05:44')).toBeInTheDocument();
  });

  it('shows cards a page at a time, so a phone never renders hundreds at once', async () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      id: String(i),
      incident: `INC-${String(i)}`,
      due: '05:44',
    }));
    render(
      <DataTable
        label="Obligations"
        columns={COLUMNS}
        items={many}
        itemKey={(d) => d.id}
        cardLabel={(d) => d.incident}
        empty={<p>Nothing open</p>}
        rowsPerPage={5}
      />,
    );
    const cards = screen.getByRole('list', { name: 'Obligations' });
    expect(within(cards).getAllByRole('listitem')).toHaveLength(5);
    await userEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(within(cards).getAllByRole('listitem')).toHaveLength(7);
  });

  it('shows the empty view instead of an empty table', () => {
    table([]);
    expect(screen.getByText('Nothing open')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
