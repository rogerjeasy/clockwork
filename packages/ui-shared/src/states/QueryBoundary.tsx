import { Stack, Text } from '@atlaskit/primitives/compiled';
import type { ErrorCode } from '@clockwork/shared';
import type { ReactNode } from 'react';
import { COPY } from '../copy';
import type { Query } from '../api/useQuery';
import { ErrorState } from './ErrorState';
import { LoadingSkeleton } from './LoadingSkeleton';
import { NoAccess } from './NoAccess';

// Jira answers 404 for issues the caller cannot browse, so both read as "no access".
const NO_ACCESS: ReadonlySet<ErrorCode> = new Set(['UNAUTHENTICATED', 'PERMISSION', 'NOT_FOUND']);

/** Renders the right state for a query so screens never hand-write the switch. */
export function QueryBoundary<T>(props: {
  query: Query<T>;
  loading?: ReactNode;
  /** Who grants access to this screen, when it is more than Jira's own permissions. */
  noAccessBody?: string;
  children: (data: T) => ReactNode;
}) {
  const { query } = props;
  if (query.status === 'loading' && query.waiting !== undefined) {
    // A calm wait, not an alarm: the server's own words (such as Clockwork
    // finishing its setup after install) while the query tries again on its own.
    return (
      <Stack space="space.100">
        {props.loading ?? <LoadingSkeleton />}
        <div role="status" aria-live="polite">
          <Text as="p">{query.waiting.message}</Text>
          <Text as="p" size="small" color="color.text.subtle">
            {COPY.retrying}
          </Text>
        </div>
      </Stack>
    );
  }
  if (query.status === 'loading') return props.loading ?? <LoadingSkeleton />;
  if (query.status === 'success') return props.children(query.data);
  if (NO_ACCESS.has(query.error.code))
    return <NoAccess {...(props.noAccessBody !== undefined && { body: props.noAccessBody })} />;
  return <ErrorState error={query.error} onRetry={query.retry} />;
}
