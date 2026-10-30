import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { DegradedBanner } from './DegradedBanner';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('shows the title, description and next action', () => {
    renderWithPlatform(
      <EmptyState
        title="Nothing yet"
        description="Clocks appear later."
        action={<a href="#setup">Set up</a>}
      />,
    );
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(screen.getByText('Clocks appear later.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set up' })).toBeInTheDocument();
  });
});

describe('DegradedBanner', () => {
  it('explains what is unavailable', () => {
    renderWithPlatform(<DegradedBanner title="Graph unavailable" body="Clocks continue." />);
    expect(screen.getByText('Graph unavailable')).toBeInTheDocument();
    expect(screen.getByText('Clocks continue.')).toBeInTheDocument();
  });
});
