import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ObligationState, WallView } from '@clockwork/shared';
import { DataTable, EmptyState, StateLozenge, useNow, type DataColumn } from '@clockwork/ui-shared';
import { useState } from 'react';
import { PAGES_COPY } from '../../copy';
import { DueCell, IncidentCell, ObligationCell, ownerText, TimeLeftCell } from '../cells';
import { ALL, ChoiceFilter } from '../ChoiceFilter';
import { PageFrame } from '../PageFrame';
import { filterRows, incidentSummaries, wallRows, type IncidentSummary } from '../wall/model';
import { OpenSetup } from '../OpenSetup';
import { ReadinessCard } from './ReadinessCard';

const C = PAGES_COPY;
const WORST_FILTERS = [
  'overdue',
  'needs_decision',
  'due_soon',
] as const satisfies readonly ObligationState[];

const styles = cssMap({
  // Readiness beside the table from md (1024 px), below it on narrower pages;
  // the DOM order is the reading order.
  layout: {
    display: 'grid',
    gap: token('space.300'),
    gridTemplateColumns: 'minmax(0, 1fr)',
    // ADS `media.above.md`, written out: lint allows no computed keys in cssMap.
    '@media (min-width: 64rem)': { gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 1fr)' },
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** The project page: one row per incident with open obligations (DESIGN.md S9, F4.4). */
export function ProjectPage() {
  return (
    <PageFrame
      handlesNotConfigured
      title={(view) =>
        view?.project ? C.project.title(view.project.name) : C.project.titleLoading
      }
    >
      {(view) => (
        <Box xcss={styles.layout}>
          {view.profile === 'missing' ? (
            <EmptyState {...C.notConfigured} action={<OpenSetup />} />
          ) : (
            <Incidents view={view} />
          )}
          <ReadinessCard view={view} />
        </Box>
      )}
    </PageFrame>
  );
}

function columns(view: WallView, now: number): DataColumn<IncidentSummary>[] {
  return [
    {
      key: 'incident',
      width: 18,
      label: C.columns.incident,
      render: (s) => <IncidentCell incident={s.incident} />,
    },
    {
      key: 'decisions',
      width: 20,
      label: C.columns.decisions,
      render: (s) => <Decisions summary={s} view={view} />,
    },
    {
      key: 'state',
      width: 11,
      label: C.columns.state,
      render: (s) => <StateLozenge state={s.worst} />,
    },
    {
      key: 'open',
      width: 11,
      label: C.columns.open,
      render: (s) => (s.open === 0 ? C.row.none : C.row.openCount(s.open)),
    },
    {
      key: 'next',
      width: 26,
      label: C.columns.next,
      render: (s) =>
        s.next ? (
          <Stack space="space.050">
            <ObligationCell row={s.next} view={view} />
            <TimeLeftCell row={s.next} now={now} />
            <DueCell row={s.next} />
          </Stack>
        ) : (
          C.row.none
        ),
    },
    {
      key: 'owner',
      width: 14,
      label: C.columns.owner,
      render: (s) => (s.next ? ownerText(s.next, view) : C.row.none),
    },
  ];
}

function Decisions({ summary, view }: { summary: IncidentSummary; view: WallView }) {
  const undecided = summary.rows.find((row) => row.kind === 'decision');
  const name = (id: string) => view.entities.find((entity) => entity.id === id)?.name ?? id;
  // A regime decided separately per legal entity names them, so two outcomes never look alike.
  const several = (regime: string) => summary.decided.filter((d) => d.regime === regime).length > 1;
  return (
    <Box xcss={styles.text}>
      <Stack space="space.025">
        {summary.decided.map(({ regime, outcome, entityIds }) => (
          <Text key={`${regime}|${entityIds.join(',')}`} as="span" size="small">
            {several(regime)
              ? C.row.forEntities(C.row.decided(regime, outcome), entityIds.map(name).join(', '))
              : C.row.decided(regime, outcome)}
          </Text>
        ))}
        {undecided?.kind === 'decision' && (
          <Text as="span" size="small" weight="medium">
            {C.row.undecided(undecided.regimes.join(', '))}
          </Text>
        )}
      </Stack>
    </Box>
  );
}

function Incidents({ view }: { view: WallView }) {
  const now = useNow();
  const [worst, setWorst] = useState<string>(ALL);
  const [regimeId, setRegimeId] = useState(ALL);
  const rows = filterRows(wallRows(view, now), {
    regimeId: regimeId === ALL ? null : regimeId,
    projectKey: null,
    mine: null,
    // A project's incidents at a glance: drills stay on the global page's wall (F10).
    drills: false,
  });
  const summaries = incidentSummaries(rows).filter((s) => worst === ALL || s.worst === worst);
  const regimes = [
    ...new Map(
      view.incidents.flatMap((i) => i.obligations.map((o) => [o.regime.id, o.regime.shortName])),
    ),
  ]
    .map(([id, label]) => ({ id, label }))
    .toSorted((a, b) => a.label.localeCompare(b.label));
  const filtered = worst !== ALL || regimeId !== ALL;
  return (
    <Stack space="space.200">
      {view.incidents.length > 0 && (
        <Inline space="space.100" shouldWrap>
          <ChoiceFilter
            label={C.project.worstFilter.label}
            choices={[
              { id: ALL, label: C.project.worstFilter.all },
              ...WORST_FILTERS.map((id) => ({ id, label: C.project.worstFilter[id] })),
            ]}
            value={worst}
            onChange={setWorst}
          />
          <ChoiceFilter
            label={C.filters.regime}
            choices={[{ id: ALL, label: C.filters.allRegimes }, ...regimes]}
            value={regimeId}
            onChange={setRegimeId}
          />
        </Inline>
      )}
      <DataTable
        label={C.project.title(view.project?.name ?? '')}
        columns={columns(view, now)}
        items={summaries}
        itemKey={(s) => s.incident.issueKey}
        cardLabel={(s) => s.incident.issueKey}
        empty={filtered ? <EmptyState {...C.noMatch} /> : <EmptyState {...C.project.empty} />}
      />
    </Stack>
  );
}
