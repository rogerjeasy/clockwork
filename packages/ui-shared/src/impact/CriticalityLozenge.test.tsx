import { screen } from '@testing-library/react';
import { CRITICALITY_LABELS } from '@clockwork/shared/impact';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { CriticalityLozenge } from './CriticalityLozenge';

describe('CriticalityLozenge', () => {
  it('names a critical service in words, so it is never shown by colour alone', () => {
    renderWithPlatform(<CriticalityLozenge criticality="critical" />);
    expect(screen.getByText(CRITICALITY_LABELS.critical)).toBeInTheDocument();
  });

  it('shows nothing for a standard service, keeping the map quiet', () => {
    const { container } = renderWithPlatform(<CriticalityLozenge criticality="standard" />);
    expect(container).toBeEmptyDOMElement();
  });
});
