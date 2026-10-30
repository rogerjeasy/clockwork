import { LoadingSkeleton, PageShell, QueryBoundary, useQuery } from '@clockwork/ui-shared';
import { PANEL_COPY } from './copy';
import { IncidentSummary } from './features/summary/IncidentSummary';

/** The Clockwork issue panel. Jira already shows the app title, so the shell shows the section name. */
export function App() {
  const summary = useQuery('v1.incident.getSummary', {});
  return (
    <PageShell title={PANEL_COPY.title} density="compact">
      <QueryBoundary query={summary} loading={<LoadingSkeleton lines={3} />}>
        {(data) => <IncidentSummary summary={data} />}
      </QueryBoundary>
    </PageShell>
  );
}
