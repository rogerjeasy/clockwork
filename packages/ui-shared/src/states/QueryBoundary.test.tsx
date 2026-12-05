import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ErrorCode } from '@clockwork/shared';
import { COPY } from '../copy';
import { renderWithPlatform } from '../testing/render';
import { QueryBoundary } from './QueryBoundary';

const retry = vi.fn();
const errorQuery = (code: ErrorCode, retryable = true) =>
  ({
    status: 'error',
    error: { code, message: 'Jira is having a moment.', retryable, requestId: 'req-42' },
    retry,
  }) as const;

describe('QueryBoundary', () => {
  it('shows a labelled loading skeleton while loading', () => {
    renderWithPlatform(
      <QueryBoundary query={{ status: 'loading', retry }}>{() => 'done'}</QueryBoundary>,
    );
    expect(screen.getByRole('status', { name: COPY.loading })).toBeInTheDocument();
  });

  it('says why it waits while an upstream error is tried again on its own', () => {
    renderWithPlatform(
      <QueryBoundary
        query={{
          status: 'loading',
          waiting: {
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Clockwork is finishing its setup on this site.',
            retryable: true,
            requestId: 'req-7',
          },
          retry,
        }}
      >
        {() => 'done'}
      </QueryBoundary>,
    );
    expect(screen.getByText('Clockwork is finishing its setup on this site.')).toBeInTheDocument();
    expect(screen.getByText(COPY.retrying)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: COPY.retry })).toBeNull();
  });

  it('renders the children with the data on success', () => {
    renderWithPlatform(
      <QueryBoundary query={{ status: 'success', data: 'INC-7', retry }}>
        {(d) => `Key ${d}`}
      </QueryBoundary>,
    );
    expect(screen.getByText('Key INC-7')).toBeInTheDocument();
  });

  it.each<ErrorCode>(['PERMISSION', 'NOT_FOUND', 'UNAUTHENTICATED'])(
    'shows the no-access state for %s',
    (code) => {
      renderWithPlatform(
        <QueryBoundary query={errorQuery(code, false)}>{() => null}</QueryBoundary>,
      );
      expect(screen.getByText(COPY.noAccess.title)).toBeInTheDocument();
    },
  );

  it('says who grants access in the screen’s own words when it has them', () => {
    renderWithPlatform(
      <QueryBoundary
        query={errorQuery('PERMISSION', false)}
        noAccessBody="Ask for the Auditor role."
      >
        {() => null}
      </QueryBoundary>,
    );
    expect(screen.getByText('Ask for the Auditor role.')).toBeInTheDocument();
    expect(screen.queryByText(COPY.noAccess.body)).not.toBeInTheDocument();
  });

  it('shows the error with its reference and retries on request', async () => {
    renderWithPlatform(
      <QueryBoundary query={errorQuery('UPSTREAM_UNAVAILABLE')}>{() => null}</QueryBoundary>,
    );
    expect(screen.getByText('Jira is having a moment.')).toBeInTheDocument();
    expect(screen.getByText(`${COPY.reference}: req-42`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: COPY.retry }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('offers no retry when the error is not retryable', () => {
    renderWithPlatform(
      <QueryBoundary query={errorQuery('VALIDATION', false)}>{() => null}</QueryBoundary>,
    );
    expect(screen.queryByRole('button', { name: COPY.retry })).not.toBeInTheDocument();
  });
});
