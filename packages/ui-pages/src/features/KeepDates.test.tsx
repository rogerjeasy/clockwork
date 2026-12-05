import { render } from '@testing-library/react';
import { textOf } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { KeepDates } from './KeepDates';

describe('KeepDates', () => {
  it('keeps each date in one piece, so a line breaks only between words', () => {
    const { container } = render(<KeepDates text="2024-01-17 to 2025-01-16" />);
    expect(textOf(container)).toBe('2024-01-17 to 2025-01-16');
    const dates = [...container.querySelectorAll('[data-date]')].map(textOf);
    expect(dates).toEqual(['2024-01-17', '2025-01-16']);
  });

  it('leaves text without a date as it is', () => {
    const { container } = render(<KeepDates text="Awaiting its final rule" />);
    expect(textOf(container)).toBe('Awaiting its final rule');
    expect(container.querySelector('[data-date]')).toBeNull();
  });
});
