import { screen } from '@testing-library/react';
import { COPY } from '@clockwork/ui-shared';
import { createFakePlatform, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { PANEL_COPY } from './copy';

const SUMMARY = {
  issueKey: 'INC-7',
  awareness: { at: '2026-11-14T04:44:00.000Z', source: 'created' as const },
};

describe('issue panel', () => {
  it('shows the awareness anchor with its source and the empty state', async () => {
    renderWithPlatform(
      <App />,
      createFakePlatform({
        handlers: { 'v1.incident.getSummary': () => ({ ok: true, data: SUMMARY }) },
      }),
    );
    expect(screen.getByRole('status', { name: COPY.loading })).toBeInTheDocument();
    expect(await screen.findByText('2026-11-14 05:44 CET (04:44 UTC)')).toBeInTheDocument();
    expect(screen.getByText('from Created')).toBeInTheDocument();
    expect(screen.getByText(PANEL_COPY.empty.title)).toBeInTheDocument();
    expect(screen.getByText(COPY.disclaimer)).toBeInTheDocument();
  });

  it('explains missing access when Jira hides the incident', async () => {
    const platform = createFakePlatform({
      handlers: {
        'v1.incident.getSummary': () => ({
          ok: false,
          error: { code: 'NOT_FOUND', message: 'x', retryable: false, requestId: 'r1' },
        }),
      },
    });
    renderWithPlatform(<App />, platform);
    expect(await screen.findByText(COPY.noAccess.title)).toBeInTheDocument();
  });
});
