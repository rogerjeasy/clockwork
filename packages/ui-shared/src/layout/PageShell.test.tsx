import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import { renderWithPlatform } from '../testing/render';
import { PageShell } from './PageShell';

function Boom(): never {
  throw new Error('render failed');
}

describe('PageShell', () => {
  it('renders the title, actions, content and the disclaimer on every surface', () => {
    renderWithPlatform(
      <PageShell
        title="Obligations"
        density="comfortable"
        actions={<button type="button">Export</button>}
      >
        <p>Body</p>
      </PageShell>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Obligations' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
    expect(screen.getByText(COPY.disclaimer)).toBeInTheDocument();
  });

  it('uses a smaller heading level in compact panels and can omit the header', () => {
    const { rerender } = renderWithPlatform(
      <PageShell title="Clocks" density="compact">
        x
      </PageShell>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Clocks' })).toBeInTheDocument();
    rerender(<PageShell density="compact">x</PageShell>);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('contains render errors and lets the user retry', async () => {
    // React re-throws render errors to window in development; keep the expected one out of the test output.
    const silence = (event: ErrorEvent) => {
      event.preventDefault();
    };
    window.addEventListener('error', silence);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWithPlatform(
      <PageShell density="compact">
        <Boom />
      </PageShell>,
    );
    // The error state loads on demand, so it stays out of the first load.
    expect(await screen.findByText(COPY.error.title)).toBeInTheDocument();
    expect(screen.getByText(COPY.disclaimer)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: COPY.retry }));
    expect(await screen.findByText(COPY.error.title)).toBeInTheDocument();
    window.removeEventListener('error', silence);
  });
});
