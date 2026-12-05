import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { DRILL_COPY, type DrillsView, type DrillSummary } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { DataTable, useMutation, usePlatformContext, type DataColumn } from '@clockwork/ui-shared';
import { useState, type ReactElement } from 'react';
import { DRILLS_COPY } from '../../copy';
import { IncidentCell } from '../cells';

const C = DRILLS_COPY;
const styles = cssMap({ text: { minWidth: '0', overflowWrap: 'anywhere' } });

/** Running or past drills: the incident, the scenario, how its time runs, and what to do. */
export function DrillTable(props: {
  readonly label: string;
  readonly drills: readonly DrillSummary[];
  readonly view: DrillsView;
  readonly onChanged: () => Promise<void>;
  readonly onReport: (drillId: string) => void;
  readonly empty: ReactElement;
}) {
  const { timezone } = usePlatformContext();
  const name = (accountId: string) =>
    props.view.people.find((p) => p.accountId === accountId)?.displayName ?? C.someone;
  const columns: readonly DataColumn<DrillSummary>[] = [
    {
      key: 'incident',
      width: 24,
      label: C.columns.incident,
      render: (d) => <IncidentCell incident={{ ...d, drill: d.mark }} />,
    },
    {
      key: 'scenario',
      width: 20,
      label: C.columns.scenario,
      render: (d) => (
        <Box xcss={styles.text}>
          <Stack space="space.025">
            <Text as="span">{d.scenario.title}</Text>
            <Text as="span" size="small" color="color.text.subtle">
              {C.startedBy(name(d.startedBy))}
            </Text>
          </Stack>
        </Box>
      ),
    },
    {
      key: 'clocks',
      width: 12,
      label: C.columns.clocks,
      render: (d) => DRILL_COPY.compression(d.mark.compression),
    },
    {
      key: 'started',
      width: 18,
      label: C.columns.started,
      render: (d) => (
        <Box xcss={styles.text}>
          <Text as="span" size="small">
            <time dateTime={d.mark.startedAt}>{formatDual(d.mark.startedAt, timezone)}</time>
          </Text>
        </Box>
      ),
    },
    {
      key: 'outcome',
      width: 14,
      label: listsEnded(props.drills) ? C.columns.outcome : C.columns.stops,
      render: (d) => <Outcome drill={d} zone={timezone} />,
    },
    {
      key: 'actions',
      width: 12,
      label: C.columns.actions,
      render: (d) =>
        d.status === 'running' ? (
          props.view.canRun && <EndDrill drill={d} onEnded={props.onChanged} />
        ) : (
          <Button
            aria-label={C.report.openLabel(d.issueKey)}
            onClick={() => {
              props.onReport(d.id);
            }}
          >
            {C.report.open}
          </Button>
        ),
    },
  ];
  return (
    <DataTable
      label={props.label}
      columns={columns}
      items={props.drills}
      itemKey={(d) => d.id}
      cardLabel={(d) => d.issueKey}
      empty={props.empty}
    />
  );
}

/** Whether the list is of ended drills, which show their outcome. */
const listsEnded = (drills: readonly DrillSummary[]) => drills[0]?.status === 'ended';

function Outcome({ drill, zone }: { readonly drill: DrillSummary; readonly zone: string }) {
  if (drill.status === 'running' || !drill.report) {
    return (
      <Box xcss={styles.text}>
        <Text as="span" size="small">
          <time dateTime={drill.mark.stopsAt}>{formatDual(drill.mark.stopsAt, zone)}</time>
        </Text>
      </Box>
    );
  }
  const { obligations } = drill.report;
  const required = obligations.filter((o) => o.result !== 'not_required');
  const met = required.filter((o) => o.result === 'met').length;
  const missed = required.filter((o) => o.result === 'missed').length;
  return (
    <Box xcss={styles.text}>
      <Stack space="space.025">
        <Text as="span">{C.outcome(met, missed, required.length)}</Text>
        {drill.endReason && (
          <Text as="span" size="small" color="color.text.subtle">
            {C.endReason[drill.endReason]}
          </Text>
        )}
      </Stack>
    </Box>
  );
}

/** "End drill", confirmed in place: its clocks stop and its report is written. */
function EndDrill({
  drill,
  onEnded,
}: {
  readonly drill: DrillSummary;
  readonly onEnded: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run, pending, error } = useMutation('v1.drills.end');
  if (!confirming) {
    return (
      <Button
        aria-label={C.end.label(drill.issueKey)}
        onClick={() => {
          setConfirming(true);
        }}
      >
        {C.end.button}
      </Button>
    );
  }
  return (
    <Stack space="space.075">
      <Box xcss={styles.text}>
        <Text as="p" size="small">
          {C.end.confirm}
        </Text>
      </Box>
      <Inline space="space.075" shouldWrap>
        <Button
          appearance="warning"
          isLoading={pending}
          onClick={() => {
            void run({ drillId: drill.id, idempotencyKey }).then(async (envelope) => {
              if (envelope.ok) await onEnded();
            });
          }}
        >
          {C.end.yes}
        </Button>
        <Button
          onClick={() => {
            setConfirming(false);
          }}
        >
          {C.end.no}
        </Button>
      </Inline>
      {error !== null && (
        <Text as="p" size="small" color="color.text.danger">
          {error.message}
        </Text>
      )}
    </Stack>
  );
}
