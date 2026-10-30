import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { Card } from './Card';

describe('Card', () => {
  it('is an article named for what it shows, so lists of cards are navigable', () => {
    renderWithPlatform(<Card label="Acme Ltd · MSA §12.3">body</Card>);
    expect(screen.getByRole('article', { name: 'Acme Ltd · MSA §12.3' })).toHaveTextContent('body');
  });

  it('can be a focus target, for links that move focus to it', () => {
    renderWithPlatform(
      <Card label="Row" id="row-1" focusable quiet>
        body
      </Card>,
    );
    const card = screen.getByRole('article', { name: 'Row' });
    expect(card).toHaveAttribute('id', 'row-1');
    expect(card).toHaveAttribute('tabindex', '-1');
  });
});
