import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { SourceChip } from './SourceChip';
import { Timestamp } from './Timestamp';

describe('Timestamp', () => {
  it('shows the instant in the user’s zone with UTC and the relative time', () => {
    // renderWithPlatform uses Europe/Paris; the fake clock is 2026-11-14 06:44 UTC.
    renderWithPlatform(<Timestamp at="2026-11-14T04:44:00.000Z" />);
    expect(screen.getByText('2026-11-14 05:44 CET (04:44 UTC)')).toHaveAttribute(
      'dateTime',
      '2026-11-14T04:44:00.000Z',
    );
    expect(screen.getByText('2 hours ago')).toBeInTheDocument();
  });
});

describe('SourceChip', () => {
  it('names the source of a value', () => {
    renderWithPlatform(<SourceChip source="Created" />);
    expect(screen.getByText('from Created')).toBeInTheDocument();
  });
});
