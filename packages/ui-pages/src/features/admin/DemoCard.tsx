import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { seedModalResultSchema, type SeedView } from '@clockwork/shared';
import {
  Card,
  QueryBoundary,
  StatusIcon,
  Timestamp,
  useClient,
  useMutation,
  usePlatform,
  useQuery,
} from '@clockwork/ui-shared';
import { useEffect, useRef, useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { DemoIncidents, ProjectChoice, Steps, type IncidentProjects } from './DemoParts';

const D = SETTINGS_COPY.setup.demo;
const S = SETTINGS_COPY.setup.status;
// Each step takes seconds, so the page asks every few seconds while the job runs.
const POLL_MS = 3000;
const RUNNING: readonly SeedView['status'][] = ['queued', 'running', 'removing'];

const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  grow: { flexGrow: 1, minWidth: '0' },
});

/** The Northwind demo on the Setup page (F12, DESIGN.md S11): load it, follow it, remove it. */
export function DemoCard(props: {
  readonly projects: IncidentProjects;
  /** Called once each time a job stops running: the other Setup cards read again. */
  readonly onSettled: () => void;
}) {
  const query = useQuery('v1.seed.get', {});
  return (
    <Card label={D.title}>
      <QueryBoundary query={query}>
        {(view) => <Demo initial={view} projects={props.projects} onSettled={props.onSettled} />}
      </QueryBoundary>
    </Card>
  );
}

/**
 * The job as it stands: polled while it runs, replaced at once by an action's
 * answer. When a run stops (loaded, removed or failed), `onSettled` runs once.
 */
function useSeedView(initial: SeedView, onSettled: () => void) {
  const client = useClient();
  const [view, setView] = useState(initial);
  const running = RUNNING.includes(view.status);
  const wasRunning = useRef(running);
  useEffect(() => {
    // The demo wrote or removed the profile, the catalogue and the roles: the other cards read again.
    if (wasRunning.current && !running) onSettled();
    wasRunning.current = running;
  }, [running, onSettled]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      void client.invoke('v1.seed.get', {}).then((envelope) => {
        if (envelope.ok) setView(envelope.data);
      });
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [client, running]);
  return [view, setView] as const;
}

function Demo(props: {
  readonly initial: SeedView;
  readonly projects: IncidentProjects;
  readonly onSettled: () => void;
}) {
  const [view, setView] = useSeedView(props.initial, props.onSettled);
  const loaded = view.status === 'done' || view.status === 'attention';
  return (
    <Inline space="space.150" alignBlock="start">
      <StatusIcon ok={loaded} label={loaded ? S.ok : S.missing} />
      <Box xcss={styles.grow}>
        <Stack space="space.150">
          <Heading size="xsmall" as="h2">
            {D.title}
          </Heading>
          <Box xcss={styles.text}>
            <Text as="p">{D.intro}</Text>
          </Box>
          <Progress view={view} />
          {view.steps.length > 0 && <Steps steps={view.steps} />}
          <DemoIncidents incidents={view.incidents} />
          {loaded && <Text as="p">{D.fourEyes}</Text>}
          {view.status === 'removed' && <Text as="p">{D.profileKept}</Text>}
          <Actions view={view} projects={props.projects} onView={setView} />
        </Stack>
      </Box>
    </Inline>
  );
}

/** Where the job stands, announced politely as it moves. */
function Progress({ view }: { view: SeedView }) {
  const name = view.people.find((p) => p.accountId === view.requestedBy)?.displayName;
  return (
    <div role="status" aria-live="polite">
      {view.status !== 'none' && (
        <Box xcss={styles.text}>
          <Stack space="space.050">
            <Text as="p" weight="medium">
              {D.status[view.status]}
            </Text>
            {view.requestedAt !== null && (
              <Stack space="space.025">
                <Text as="p" size="small" color="color.text.subtle">
                  {D.requested(name ?? D.someone, view.project?.name ?? null)}
                </Text>
                <Timestamp at={view.requestedAt} />
              </Stack>
            )}
          </Stack>
        </Box>
      )}
    </div>
  );
}

/**
 * What the person can do next: load, resume, or remove. Removing deletes
 * incidents, so it is confirmed in a Forge modal that lists what goes and
 * what stays (DESIGN.md §7).
 */
function Actions(props: {
  readonly view: SeedView;
  readonly projects: IncidentProjects;
  readonly onView: (view: SeedView) => void;
}) {
  const { view } = props;
  const platform = usePlatform();
  const start = useMutation('v1.seed.start');
  const [projectKey, setProjectKey] = useState(view.project?.key ?? props.projects[0]?.key ?? null);
  const stopped = view.status === 'failed' || view.status === 'stalled';
  const canLoad = view.operation !== 'seed' || stopped;
  const offerLoad = canLoad && view.ownData === undefined;
  const canRemove = view.operation === 'seed' || (view.operation === 'remove' && stopped);
  const error = start.error;
  if (RUNNING.includes(view.status)) return null;
  const load = () => {
    if (projectKey === null) return;
    void start.run({ projectKey, idempotencyKey: crypto.randomUUID() }).then((envelope) => {
      if (envelope.ok) props.onView(envelope.data);
    });
  };
  const confirmRemove = () => {
    void platform.openModal({
      context: { v: 1, dialog: { kind: 'removeDemo' }, seed: view },
      size: 'medium',
      onClose: (payload) => {
        const result = seedModalResultSchema.safeParse(payload);
        if (result.success) props.onView(result.data.seed);
      },
    });
  };
  return (
    <Stack space="space.150">
      {/* A site with its own data is told why before anything is pressed, and offered no start. */}
      {canLoad && view.ownData !== undefined && (
        <Box xcss={styles.text}>
          <Text as="p" weight="medium">
            {D.ownData[view.ownData]}
          </Text>
        </Box>
      )}
      {offerLoad && (
        <ProjectChoice projects={props.projects} value={projectKey} onChange={setProjectKey} />
      )}
      <Inline space="space.150" alignBlock="center" shouldWrap>
        {offerLoad && (
          <Button
            appearance="primary"
            isDisabled={projectKey === null}
            isLoading={start.pending}
            onClick={load}
          >
            {stopped && view.operation === 'seed' ? D.resume : D.start}
          </Button>
        )}
        {canRemove && (
          <Button onClick={confirmRemove}>
            {view.operation === 'remove' ? D.resumeRemove : D.remove}
          </Button>
        )}
      </Inline>
      <div role="alert">
        {error && (
          <Text as="p" color="color.text.danger">
            {error.message}
          </Text>
        )}
      </div>
    </Stack>
  );
}
