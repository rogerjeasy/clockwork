import { cssMap } from '@atlaskit/css';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { PortfolioIncident } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { DataTable, EmptyState, formatSpan, type DataColumn } from '@clockwork/ui-shared';
import { PORTFOLIO_COPY } from '../../copy';
import { IncidentCell } from '../cells';

const C = PORTFOLIO_COPY;
const T = C.table;

const styles = cssMap({
  // Figures use tabular numerals; long text wraps instead of widening the page.
  figure: { fontVariantNumeric: 'tabular-nums', minWidth: '0', overflowWrap: 'anywhere' },
});

function Figure({ text, detail }: { text: string; detail?: string | null }) {
  return (
    <Box xcss={styles.figure}>
      <Stack space="space.025">
        <Text as="span">{text}</Text>
        {detail !== undefined && detail !== null && (
          <Text as="span" size="small" color="color.text.subtle">
            {detail}
          </Text>
        )}
      </Stack>
    </Box>
  );
}

function FirstNotice({ incident, zone }: { incident: PortfolioIncident; zone: string }) {
  const notice = incident.firstNotification;
  if (notice === null) return <Figure text={T.noNotice} />;
  const margin =
    notice.marginMs === null
      ? T.noDeadline
      : C.margin(formatSpan(notice.marginMs), notice.marginMs < 0);
  return (
    <Figure
      text={`${notice.title} · ${notice.counterpart}`}
      detail={`${formatDual(notice.submittedAt, zone)} · ${margin}`}
    />
  );
}

function columns(zone: string): DataColumn<PortfolioIncident>[] {
  return [
    {
      key: 'incident',
      width: 22,
      label: T.columns.incident,
      render: (incident) => (
        <Stack space="space.050">
          <IncidentCell incident={incident} />
          {incident.demo && (
            <Inline>
              <Lozenge>{T.demo}</Lozenge>
            </Inline>
          )}
        </Stack>
      ),
    },
    {
      key: 'awareness',
      width: 14,
      label: T.columns.awareness,
      render: (incident) => <Figure text={formatDual(incident.awarenessAt, zone)} />,
    },
    {
      key: 'classify',
      width: 10,
      label: T.columns.classify,
      render: (incident) => (
        <Figure
          text={
            incident.timeToClassifyMs === null
              ? T.notDecided
              : formatSpan(incident.timeToClassifyMs)
          }
        />
      ),
    },
    {
      key: 'notice',
      width: 22,
      label: T.columns.firstNotice,
      render: (incident) => <FirstNotice incident={incident} zone={zone} />,
    },
    {
      key: 'deadlines',
      width: 14,
      label: T.columns.deadlines,
      render: ({ deadlines: d }) => (
        <Figure text={T.deadlines(d.onTime, d.late, d.overdue, d.open)} />
      ),
    },
    {
      key: 'approval',
      width: 10,
      label: T.columns.approval,
      render: ({ approvals }) => (
        <Figure
          text={
            approvals.latenciesMs.length === 0
              ? approvals.pending > 0
                ? T.approvalPending(approvals.pending)
                : T.noApproval
              : approvals.latenciesMs.map((ms) => formatSpan(ms)).join(', ')
          }
          detail={
            approvals.latenciesMs.length > 0 && approvals.pending > 0
              ? T.approvalPending(approvals.pending)
              : null
          }
        />
      ),
    },
    {
      key: 'unapproved',
      width: 8,
      label: T.columns.unapproved,
      render: (incident) => <Figure text={String(incident.unapprovedFilings)} />,
    },
  ];
}

/** One row per incident behind the chosen figure (F11 drill-down). */
export function IncidentTable(props: {
  readonly label: string;
  readonly incidents: readonly PortfolioIncident[];
  readonly zone: string;
}) {
  return (
    <DataTable
      label={props.label}
      columns={columns(props.zone)}
      items={props.incidents}
      itemKey={(incident) => incident.issueKey}
      cardLabel={(incident) => incident.issueKey}
      empty={<EmptyState {...C.empty} />}
      rowsPerPage={25}
    />
  );
}
