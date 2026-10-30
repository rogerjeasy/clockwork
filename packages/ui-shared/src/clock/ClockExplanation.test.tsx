import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithPlatform } from '../testing/render';
import { ClockExplanation } from './ClockExplanation';

describe('ClockExplanation', () => {
  it('renders the explanation lines with the source as a link', () => {
    renderWithPlatform(
      <ClockExplanation
        lines={[
          { kind: 'clock', text: '4 h from classification: sets the deadline' },
          { kind: 'step', text: '+ 4 h → 2026-11-14 05:44 CET (04:44 UTC)' },
          {
            kind: 'source',
            text: 'Source: CDR (EU) 2025/301 Art. 5(1)(a) · rules v2025.02',
            href: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
          },
        ]}
      />,
    );
    expect(screen.getByText('4 h from classification: sets the deadline')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /CDR \(EU\) 2025\/301/ })).toHaveAttribute(
      'href',
      'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
    );
  });
});
