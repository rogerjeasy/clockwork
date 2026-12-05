import Button from '@atlaskit/button/new';
import { Inline, Show, Stack } from '@atlaskit/primitives/compiled';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import type { WallView } from '@clockwork/shared';
import {
  DataTable,
  EmptyState,
  StateLozenge,
  useNow,
  usePlatformContext,
  type DataColumn,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { PAGES_COPY } from '../../copy';
import { DueCell, IncidentCell, ObligationCell, ownerText, TimeLeftCell } from '../cells';
import { ALL, ChoiceFilter } from '../ChoiceFilter';
import { PageFrame } from '../PageFrame';
import {
  approvalRows,
  countViews,
  filterRows,
  inView,
  VIEW_IDS,
  wallRows,
  type WallRow,
  type WallViewId,
} from './model';

const C = PAGES_COPY;

/** The global page's Obligations wall (DESIGN.md S10, F4.4). */
export function WallPage() {
  return <PageFrame title={() => C.wall.title}>{(view) => <Wall view={view} />}</PageFrame>;
}

function columns(view: WallView, now: number): DataColumn<WallRow>[] {
  return [
    {
      key: 'incident',
      width: 18,
      label: C.columns.incident,
      render: (row) => <IncidentCell incident={row.incident} />,
    },
    {
      key: 'obligation',
      width: 26,
      label: C.columns.obligation,
      render: (row) => <ObligationCell row={row} view={view} />,
    },
    {
      key: 'state',
      width: 11,
      label: C.columns.state,
      render: (row) => <StateLozenge state={row.state} />,
    },
    {
      key: 'left',
      width: 14,
      label: C.columns.timeLeft,
      render: (row) => <TimeLeftCell row={row} now={now} />,
    },
    { key: 'due', width: 17, label: C.columns.due, render: (row) => <DueCell row={row} /> },
    { key: 'owner', width: 14, label: C.columns.owner, render: (row) => ownerText(row, view) },
  ];
}

function Wall({ view }: { view: WallView }) {
  const now = useNow();
  const { accountId } = usePlatformContext();
  const [tab, setTab] = useState(0);
  const [regimeId, setRegimeId] = useState(ALL);
  const [projectKey, setProjectKey] = useState(ALL);
  const [mine, setMine] = useState(false);
  const [drills, setDrills] = useState(false);

  const filter = {
    regimeId: regimeId === ALL ? null : regimeId,
    projectKey: projectKey === ALL ? null : projectKey,
    mine: mine ? (accountId ?? null) : null,
    drills,
  };
  const rows = filterRows(wallRows(view, now), filter);
  const approvals = filterRows(approvalRows(view, now), filter);
  const counts = countViews(rows, now, approvals);
  const filtered = regimeId !== ALL || projectKey !== ALL || mine || drills;
  const regimes = uniqueBy(
    view.incidents.flatMap((i) =>
      i.obligations.map((o) => ({ id: o.regime.id, label: o.regime.shortName })),
    ),
  );
  const projects = uniqueBy(
    view.incidents.map((i) => ({ id: i.project.key, label: i.project.name })),
  );
  const cols = columns(view, now);

  return (
    <Stack space="space.200">
      <Inline space="space.100" shouldWrap>
        <ChoiceFilter
          label={C.filters.regime}
          choices={[{ id: ALL, label: C.filters.allRegimes }, ...regimes]}
          value={regimeId}
          onChange={setRegimeId}
        />
        {projects.length > 1 && (
          <ChoiceFilter
            label={C.filters.project}
            choices={[{ id: ALL, label: C.filters.allProjects }, ...projects]}
            value={projectKey}
            onChange={setProjectKey}
          />
        )}
        {accountId !== undefined && (
          <Button
            isSelected={mine}
            aria-pressed={mine}
            onClick={() => {
              setMine(!mine);
            }}
          >
            {C.filters.mine}
          </Button>
        )}
        {view.incidents.some((incident) => incident.drill) && (
          <Button
            isSelected={drills}
            aria-pressed={drills}
            onClick={() => {
              setDrills(!drills);
            }}
          >
            {C.filters.drills}
          </Button>
        )}
      </Inline>
      {/* Five tabs do not fit a phone (the page's iframe can be 280 px wide): below
          `xs` the views are a wrapping group of toggle buttons, each with its count. */}
      <Show below="xs">
        <ChoiceFilter
          label={C.wall.viewChoice}
          choices={VIEW_IDS.map((id) => ({
            id,
            label: C.wall.viewTab(C.wall.views[id], counts[id]),
          }))}
          value={VIEW_IDS[tab] ?? ''}
          onChange={(id) => {
            setTab(VIEW_IDS.findIndex((view) => view === id));
          }}
        />
      </Show>
      <Tabs id="wall-views" selected={tab} onChange={setTab} shouldUnmountTabPanelOnChange>
        <Show above="xs">
          <TabList>
            {VIEW_IDS.map((id) => (
              <Tab key={id}>{C.wall.viewTab(C.wall.views[id], counts[id])}</Tab>
            ))}
          </TabList>
        </Show>
        {VIEW_IDS.map((id: WallViewId) => (
          <TabPanel key={id}>
            <Stack space="space.200" grow="fill">
              <DataTable
                label={C.wall.views[id]}
                columns={cols}
                items={id === 'approval' ? approvals : rows.filter((row) => inView(row, id, now))}
                itemKey={(row) => row.id}
                cardLabel={(row) => row.incident.issueKey}
                empty={
                  filtered ? <EmptyState {...C.noMatch} /> : <EmptyState {...C.wall.empty[id]} />
                }
              />
            </Stack>
          </TabPanel>
        ))}
      </Tabs>
    </Stack>
  );
}

function uniqueBy<T extends { id: string; label: string }>(items: readonly T[]): T[] {
  const seen = new Map<string, T>();
  for (const item of items) if (!seen.has(item.id)) seen.set(item.id, item);
  return [...seen.values()].toSorted((a, b) => a.label.localeCompare(b.label));
}
