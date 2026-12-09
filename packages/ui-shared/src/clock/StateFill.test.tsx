import { OBLIGATION_STATES } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { StateFill } from './StateFill';

describe('StateFill', () => {
  it('shows every state’s icon, decorative, for the control around it to name', () => {
    for (const state of [...OBLIGATION_STATES, 'upcoming' as const]) {
      const { container, unmount } = renderWithPlatform(<StateFill state={state} />);
      const icon = container.querySelector('svg');
      expect(icon).not.toBeNull();
      expect(icon?.closest('[aria-hidden="true"], [role="presentation"]')).not.toBeNull();
      unmount();
    }
  });
});
