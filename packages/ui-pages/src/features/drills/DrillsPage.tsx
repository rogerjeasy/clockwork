import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { DrillsView } from '@clockwork/shared';
import {
  DegradedBanner,
  EmptyState,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  Timestamp,
  useClient,
  useQuery,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { DRILLS_COPY, PAGES_COPY } from '../../copy';
import { DrillReport } from './DrillReport';
import { DrillTable } from './DrillTable';
import { StartDrill } from './StartDrill';

const C = DRILLS_COPY;

/** Apps › Clockwork › Drills (F10): start a tabletop exercise, follow it, read its report. */
export function DrillsPage() {
  const query = useQuery('v1.drills.list', {});
  const client = useClient();
  // The list as last re-read after an action or a refresh; the first read until then.
  const [latest, setLatest] = useState<DrillsView | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    const envelope = await client.invoke('v1.drills.list', {});
    setRefreshing(false);
    if (envelope.ok) setLatest(envelope.data);
  };
  const view = latest ?? (query.status === 'success' ? query.data : null);
  const actions = view && (
    <Inline space="space.100" alignBlock="center">
      <Text as="span" size="small" color="color.text.subtlest">
        {PAGES_COPY.updated}
      </Text>
      <Timestamp at={view.generatedAt} />
      <Button isLoading={refreshing} onClick={() => void refresh()}>
        {PAGES_COPY.refresh}
      </Button>
    </Inline>
  );
  return (
    <PageShell title={C.title} density="comfortable" actions={actions}>
      <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
        {(data) => <Drills view={latest ?? data} onChanged={refresh} />}
      </QueryBoundary>
    </PageShell>
  );
}

function Drills({
  view,
  onChanged,
}: {
  readonly view: DrillsView;
  readonly onChanged: () => Promise<void>;
}) {
  const [reportOf, setReportOf] = useState<string | null>(null);
  if (view.profile === 'missing') return <EmptyState {...C.notConfigured} />;
  const opened = view.drills.find((drill) => drill.id === reportOf);
  if (opened?.report) {
    return (
      <DrillReport
        drill={opened}
        report={opened.report}
        view={view}
        onBack={() => {
          setReportOf(null);
        }}
      />
    );
  }
  const running = view.drills.filter((drill) => drill.status === 'running');
  const past = view.drills.filter((drill) => drill.status === 'ended');
  const namesMissing = view.drills.length > 0 && view.people.length === 0;
  return (
    <Stack space="space.300">
      {namesMissing && <DegradedBanner {...C.namesUnavailable} />}
      <Text as="p">{C.intro}</Text>
      <StartDrill view={view} onStarted={onChanged} />
      <Stack space="space.150">
        <Heading size="small" as="h2">
          {C.running.heading}
        </Heading>
        <DrillTable
          label={C.running.heading}
          drills={running}
          view={view}
          onChanged={onChanged}
          onReport={setReportOf}
          empty={<EmptyState title={C.running.none} />}
        />
      </Stack>
      <Stack space="space.150">
        <Heading size="small" as="h2">
          {C.past.heading}
        </Heading>
        <DrillTable
          label={C.past.heading}
          drills={past}
          view={view}
          onChanged={onChanged}
          onReport={setReportOf}
          empty={<EmptyState {...C.past.empty} />}
        />
      </Stack>
    </Stack>
  );
}
