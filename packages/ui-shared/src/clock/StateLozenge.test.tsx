import { screen } from '@testing-library/react';
import { OBLIGATION_STATES } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { STATE_PRESENTATION } from './statePresentation';
import { StateLozenge } from './StateLozenge';

describe('StateLozenge', () => {
  it('shows every state as text and an icon, never colour alone (DESIGN.md §8)', () => {
    for (const state of OBLIGATION_STATES) {
      const { unmount, container } = renderWithPlatform(<StateLozenge state={state} />);
      expect(screen.getByText(STATE_PRESENTATION[state].label)).toBeInTheDocument();
      expect(container.querySelector('svg')).not.toBeNull();
      unmount();
    }
  });

  it('can show the upcoming state of a regime not yet in force', () => {
    renderWithPlatform(<StateLozenge state="upcoming" />);
    expect(screen.getByText('Upcoming')).toBeInTheDocument();
  });

  it('can lead with a count, for the summary strip', () => {
    renderWithPlatform(<StateLozenge state="overdue" count={2} />);
    expect(screen.getByText('2 Overdue')).toBeInTheDocument();
  });
});
