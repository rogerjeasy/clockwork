import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { PORTFOLIO_PERIODS, type PortfolioPeriod, type PortfolioView } from '@clockwork/shared';
import { isValidZone } from '@clockwork/shared/time';
import {
  DegradedBanner,
  download,
  EmptyState,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  textFileUrl,
  usePlatformContext,
  useQuery,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { PORTFOLIO_COPY } from '../../copy';
import { ChoiceFilter } from '../ChoiceFilter';
import { Figures, Regimes, type DrillProps } from './Figures';
import { IncidentTable } from './IncidentTable';
import {
  drillDown,
  exportName,
  periodDates,
  portfolioCsv,
  portfolioJson,
  type FigureId,
} from './model';

const C = PORTFOLIO_COPY;

const PERIODS = PORTFOLIO_PERIODS.map((id) => ({ id, label: C.period.options[id] }));

const isPeriod = (id: string): id is PortfolioPeriod =>
  (PORTFOLIO_PERIODS as readonly string[]).includes(id);

/**
 * Builds the file in the page and hands it to the browser. The export holds
 * the figures already on screen, so it is not a new disclosure and is not
 * written to any incident's evidence (ADR-40).
 */
function exportView(view: PortfolioView, kind: 'csv' | 'json') {
  const text = kind === 'csv' ? portfolioCsv(view) : portfolioJson(view);
  const url = textFileUrl(text, kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json');
  download(url, exportName(view, kind));
  // The browser has taken the file once the click's task ends.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

/** The Portfolio page (F11, DESIGN.md S10 "Metrics"): how the organisation meets its deadlines. */
export function PortfolioPage() {
  const { timezone } = usePlatformContext();
  const [period, setPeriod] = useState<PortfolioPeriod>('last_90_days');
  // A zone Jira reports but the server cannot read falls back to UTC rather than failing.
  const query = useQuery('v1.portfolio.get', {
    period,
    ...(isValidZone(timezone) && { zone: timezone }),
  });
  const view = query.status === 'success' ? query.data : null;
  const exportable = view !== null && view.incidents.length > 0;
  const actions = exportable && (
    <Inline space="space.100" shouldWrap>
      <Button
        onClick={() => {
          exportView(view, 'csv');
        }}
      >
        {C.export.csv}
      </Button>
      <Button
        onClick={() => {
          exportView(view, 'json');
        }}
      >
        {C.export.json}
      </Button>
    </Inline>
  );
  return (
    <PageShell title={C.title} density="comfortable" {...(actions !== false && { actions })}>
      <Stack space="space.200">
        <ChoiceFilter
          label={C.period.label}
          choices={PERIODS}
          value={period}
          onChange={(id) => {
            if (isPeriod(id)) setPeriod(id);
          }}
        />
        <QueryBoundary
          query={query}
          loading={<LoadingSkeleton lines={4} />}
          noAccessBody={C.noAccess}
        >
          {(loaded) => <Report view={loaded} />}
        </QueryBoundary>
      </Stack>
    </PageShell>
  );
}

function Notes({ view }: { view: PortfolioView }) {
  const { start, end } = periodDates(view);
  const notes = [
    C.covers(view.figures.incidents.count, start, end, view.period.zone),
    ...(view.scope === 'projects' ? [C.scopeProjects] : []),
    ...(view.excluded.drill > 0 ? [C.drills(view.excluded.drill)] : []),
    ...(view.figures.incidents.demo > 0 ? [C.demo(view.figures.incidents.demo)] : []),
  ];
  return (
    <Stack space="space.050">
      {notes.map((note) => (
        <Text key={note} as="p" color="color.text.subtle">
          {note}
        </Text>
      ))}
    </Stack>
  );
}

function Report({ view }: { view: PortfolioView }) {
  const [selected, setSelected] = useState<FigureId | null>(null);
  if (view.profile === 'missing') return <EmptyState {...C.notConfigured} />;
  const drill: DrillProps = { selected, onSelect: setSelected };
  const label = selected === null ? C.table.label : C.showing(figureName(view, selected));
  return (
    <Stack space="space.300">
      <Notes view={view} />
      {view.truncated && (
        <DegradedBanner title={C.truncated.title} body={C.truncated.body(view.limit)} />
      )}
      {view.incidents.length === 0 ? (
        <EmptyState {...C.empty} />
      ) : (
        <>
          <Figures view={view} drill={drill} />
          <Regimes view={view} drill={drill} />
          <Stack space="space.150">
            <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
              {/* Announced when a figure is chosen, so the change below is not silent. */}
              <Box aria-live="polite">
                <Heading size="small" as="h2">
                  {label}
                </Heading>
              </Box>
              {selected !== null && (
                <Button
                  spacing="compact"
                  onClick={() => {
                    setSelected(null);
                  }}
                >
                  {C.showAll}
                </Button>
              )}
            </Inline>
            <IncidentTable
              label={label}
              incidents={drillDown(view, selected)}
              zone={view.period.zone}
            />
          </Stack>
        </>
      )}
    </Stack>
  );
}

/** The figure's own words, for the table's heading. */
function figureName(view: PortfolioView, id: FigureId): string {
  const T = C.tiles;
  const names: Record<string, string> = {
    open: T.open.label,
    classified: T.classify.label,
    notified: T.firstNotice.label,
    onTime: `${T.deadlines.label}: ${T.deadlines.onTime}`,
    late: `${T.deadlines.label}: ${T.deadlines.late}`,
    overdue: `${T.deadlines.label}: ${T.deadlines.overdue}`,
    approvals: T.approval.label,
    unapproved: T.unapproved.label,
  };
  return names[id] ?? view.figures.regimes.find((r) => `regime:${r.id}` === id)?.shortName ?? id;
}
