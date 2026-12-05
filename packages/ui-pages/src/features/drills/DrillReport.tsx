import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { token } from '@atlaskit/tokens';
import {
  DRILL_COPY,
  drillSpan,
  type DrillReport as Report,
  type DrillResult,
  type DrillsView,
  type DrillSummary,
} from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import {
  Card,
  DataTable,
  DrillLozenge,
  download,
  fileUrl,
  useClient,
  usePlatformContext,
  type DataColumn,
} from '@clockwork/ui-shared';
import { useEffect, useState } from 'react';
import { DRILLS_COPY } from '../../copy';

const C = DRILLS_COPY.report;
const R = DRILL_COPY.report;
const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  facts: {
    display: 'grid',
    gap: token('space.075'),
    marginBlock: token('space.0'),
    paddingInlineStart: token('space.0'),
    // ADS `media.above.xs`, written out: lint allows no computed keys in cssMap.
    '@media (min-width: 30rem)': { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' },
  },
  value: { minWidth: '0', overflowWrap: 'anywhere', marginInlineStart: token('space.0') },
});

// Met reads as success; a deadline missed or filed late reads as a problem.
const APPEARANCE = {
  met: 'success',
  late: 'moved',
  missed: 'removed',
  open: 'inprogress',
  not_required: 'default',
} as const satisfies Record<DrillResult, string>;

type Obligation = Report['obligations'][number];

/** A drill's report (F10): pace, obligations against virtual deadlines, escalations, exports. */
export function DrillReport(props: {
  readonly drill: DrillSummary;
  readonly report: Report;
  readonly view: DrillsView;
  readonly onBack: () => void;
}) {
  const { drill, report } = props;
  const { timezone } = usePlatformContext();
  const at = (iso: string) => formatDual(iso, timezone);
  const starter = props.view.people.find((p) => p.accountId === drill.startedBy)?.displayName;
  const span = (ms: number | null) => (ms === null ? DRILL_COPY.notReached : drillSpan(ms));
  const { approvals } = report;
  const facts: readonly (readonly [string, string])[] = [
    [R.scenario, drill.scenario.title],
    [R.clocks, DRILL_COPY.compression(drill.mark.compression)],
    [R.startedBy, starter ?? DRILLS_COPY.someone],
    [R.started, at(drill.mark.startedAt)],
    [R.ended, at(report.endedAt)],
    ...(drill.endReason ? [[R.why, DRILL_COPY.endReason[drill.endReason]] as const] : []),
    [R.timeToClassify, span(report.timeToClassifyMs)],
    [R.timeToFirstNotice, span(report.timeToFirstNoticeMs)],
    [
      R.approvals,
      approvals.count === 0 || approvals.averageMs === null || approvals.longestMs === null
        ? R.noApprovals
        : R.approvalsValue(
            approvals.count,
            drillSpan(approvals.averageMs),
            drillSpan(approvals.longestMs),
          ),
    ],
  ];
  return (
    <Stack space="space.300">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Button onClick={props.onBack}>{C.close}</Button>
        <Exports drill={drill} />
      </Inline>
      <Card label={R.title(drill.issueKey)}>
        <Stack space="space.200">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Heading size="small" as="h2">
              {R.title(drill.issueKey)}
            </Heading>
            <DrillLozenge />
          </Inline>
          <Text as="p" color="color.text.subtle">
            {R.virtualNote}
          </Text>
          <Box as="dl" xcss={styles.facts}>
            {facts.map(([term, value]) => (
              <Fact key={term} term={term} value={value} />
            ))}
          </Box>
        </Stack>
      </Card>
      <Stack space="space.150">
        <Heading size="small" as="h3">
          {R.obligations}
        </Heading>
        <DataTable
          label={R.obligations}
          columns={obligationColumns(at)}
          items={report.obligations}
          itemKey={(o) => o.key}
          cardLabel={(o) => o.title}
          empty={<Text as="p">{R.none}</Text>}
        />
      </Stack>
      <Stack space="space.150">
        <Heading size="small" as="h3">
          {R.escalations}
        </Heading>
        {report.escalations.length === 0 ? (
          <Text as="p">{R.none}</Text>
        ) : (
          <Stack as="ul" space="space.075">
            {report.escalations.map((e) => (
              <Box as="li" key={`${e.title}|${e.at}|${String(e.threshold)}`} xcss={styles.text}>
                <Text as="span">{R.escalationLine(e.title, e.threshold, at(e.at))}</Text>
              </Box>
            ))}
          </Stack>
        )}
      </Stack>
      <Text as="p" size="small" color="color.text.subtle">
        {R.footer}
      </Text>
    </Stack>
  );
}

function Fact({ term, value }: { readonly term: string; readonly value: string }) {
  return (
    <>
      <Box as="dt" xcss={styles.text}>
        <Text as="span" weight="medium">
          {term}
        </Text>
      </Box>
      <Box as="dd" xcss={styles.value}>
        <Text as="span">{value}</Text>
      </Box>
    </>
  );
}

function obligationColumns(at: (iso: string) => string): readonly DataColumn<Obligation>[] {
  const time = (iso: string | null) => (
    <Box xcss={styles.text}>
      <Text as="span" size="small">
        {iso === null ? '—' : <time dateTime={iso}>{at(iso)}</time>}
      </Text>
    </Box>
  );
  return [
    {
      key: 'obligation',
      width: 34,
      label: C.columns.obligation,
      render: (o) => (
        <Box xcss={styles.text}>
          <Stack space="space.025">
            <Text as="span">{o.title}</Text>
            <Text as="span" size="small" color="color.text.subtle">
              {o.counterpart}
            </Text>
          </Stack>
        </Box>
      ),
    },
    {
      key: 'result',
      width: 16,
      label: C.columns.result,
      render: (o) => (
        <Lozenge appearance={APPEARANCE[o.result]}>{DRILL_COPY.result[o.result]}</Lozenge>
      ),
    },
    { key: 'due', width: 25, label: C.columns.due, render: (o) => time(o.dueAt) },
    { key: 'filed', width: 25, label: C.columns.filed, render: (o) => time(o.submittedAt) },
  ];
}

/** PDF and JSON downloads, built on the server so they match the evidence it holds. */
function Exports({ drill }: { readonly drill: DrillSummary }) {
  const client = useClient();
  const [busy, setBusy] = useState<'pdf' | 'json' | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  // The last file stays valid until another replaces it or the report closes.
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const take = (format: 'pdf' | 'json') => {
    setBusy(format);
    setMessage(null);
    void client.invoke('v1.drills.exportReport', { drillId: drill.id, format }).then((envelope) => {
      setBusy(null);
      if (!envelope.ok) {
        setMessage({ ok: false, text: envelope.error.message });
        return;
      }
      const next = fileUrl(envelope.data);
      download(next, envelope.data.filename);
      setUrl(next);
      setMessage({ ok: true, text: C.downloaded(envelope.data.filename) });
    });
  };
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Button
        isLoading={busy === 'pdf'}
        onClick={() => {
          take('pdf');
        }}
      >
        {C.pdf}
      </Button>
      <Button
        isLoading={busy === 'json'}
        onClick={() => {
          take('json');
        }}
      >
        {C.json}
      </Button>
      <Box role="status" xcss={styles.text}>
        {message && (
          <SectionMessage appearance={message.ok ? 'success' : 'error'}>
            <Text as="p">{message.text}</Text>
          </SectionMessage>
        )}
      </Box>
    </Inline>
  );
}
