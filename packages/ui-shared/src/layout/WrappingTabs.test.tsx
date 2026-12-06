import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { WrappingTabs, type TabItem } from './WrappingTabs';

const TABS: readonly TabItem[] = [
  { id: 'clocks', label: 'Clocks', content: <p>Clock list</p> },
  { id: 'classify', label: 'Classify', content: <input aria-label="Draft fact" /> },
  { id: 'impact', label: 'Impact', content: <p>Impact view</p> },
];

function Harness(props: { readonly onChange?: (id: string) => void }) {
  const [selected, setSelected] = useState('clocks');
  return (
    <WrappingTabs
      id="views"
      label="Incident views"
      tabs={TABS}
      selected={selected}
      onChange={(id) => {
        props.onChange?.(id);
        setSelected(id);
      }}
    />
  );
}

describe('WrappingTabs', () => {
  it('is a named tab list whose selected tab labels the one visible panel', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Incident views' })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Clocks', 'Classify', 'Impact']);
    const clocks = screen.getByRole('tab', { name: 'Clocks' });
    expect(clocks).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Impact' })).toHaveAttribute('aria-selected', 'false');
    const panel = screen.getByRole('tabpanel', { name: 'Clocks' });
    expect(panel).toHaveTextContent('Clock list');
    expect(clocks).toHaveAttribute('aria-controls', panel.id);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  });

  it('keeps only the selected tab in the Tab order', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Clocks' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Classify' })).toHaveAttribute('tabindex', '-1');
  });

  it('selects a tab on click', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Impact' }));
    expect(onChange).toHaveBeenCalledWith('impact');
    expect(screen.getByRole('tabpanel', { name: 'Impact' })).toHaveTextContent('Impact view');
  });

  it('moves with the arrow keys, wrapping at either end, and with Home and End', async () => {
    render(<Harness />);
    const tab = (name: string) => screen.getByRole('tab', { name });
    await userEvent.click(tab('Clocks'));
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Classify')).toHaveFocus();
    expect(tab('Classify')).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(tab('Impact')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Clocks')).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(tab('Impact')).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Home}');
    expect(tab('Clocks')).toHaveFocus();
    expect(tab('Clocks')).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps a visited panel mounted, hidden, so what was typed there survives', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Classify' }));
    await userEvent.type(screen.getByLabelText('Draft fact'), 'outage');
    await userEvent.click(screen.getByRole('tab', { name: 'Clocks' }));
    expect(screen.getByLabelText('Draft fact', { selector: 'input' })).not.toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Classify' }));
    expect(screen.getByLabelText('Draft fact')).toHaveValue('outage');
  });

  it('shows the first tab when the selected one is not offered', () => {
    render(<WrappingTabs id="v" label="Views" tabs={TABS} selected="drafts" onChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: 'Clocks' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Clocks' })).toBeInTheDocument();
  });
});
