import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { SetupView } from '@clockwork/shared';
import {
  Card,
  COPY,
  DataTable,
  EmptyState,
  GLOBAL_PAGE,
  GLOBAL_ROUTES,
  QueryBoundary,
  useClient,
  usePlatform,
  useQuery,
  type DataColumn,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { KeepDates } from '../KeepDates';
import { DemoCard } from './DemoCard';
import { RecordCard } from './RecordCard';
import { AutomationItem, IncidentProjectItem, RovoItem } from './SiteItems';
import { Item } from './SetupItem';
import { WorkflowGuardCard } from './WorkflowGuardCard';

const C = SETTINGS_COPY.setup;

const styles = cssMap({
  tab: { paddingBlockStart: token('space.200') },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

type Regime = SetupView['regimes'][number];

/** The setup checklist (F1.1 P10, DESIGN.md S11): each item, its state, and where to fix it. */
export function SetupTab(props: { readonly onMapRoles: () => void }) {
  const query = useQuery('v2.setup.get', {});
  // An action on the page answers with the new view, which replaces the first load.
  const [updated, setUpdated] = useState<SetupView | null>(null);
  return (
    <Box xcss={styles.tab}>
      <QueryBoundary query={query} noAccessBody={SETTINGS_COPY.admin.noAccess}>
        {(view) => (
          <Setup
            view={updated ?? view}
            onMapRoles={props.onMapRoles}
            onUpdated={setUpdated}
            onRecheck={() => {
              setUpdated(null);
              query.retry();
            }}
          />
        )}
      </QueryBoundary>
    </Box>
  );
}

function Setup({
  view,
  onMapRoles,
  onUpdated,
  onRecheck,
}: {
  view: SetupView;
  onMapRoles: () => void;
  onUpdated: (view: SetupView) => void;
  onRecheck: () => void;
}) {
  const platform = usePlatform();
  const client = useClient();
  const shortName = (id: string) => view.regimes.find((r) => r.id === id)?.shortName ?? id;
  const { profile, catalogue } = view;
  // A demo removal saves an empty catalogue: it describes nothing, so it is not set up.
  const described = catalogue !== null && catalogue.services + catalogue.customers > 0;
  const missing = profile.readiness.reduce((sum, r) => sum + r.missing.length, 0);
  const applying = [...new Set(profile.readiness.flatMap((r) => r.applies))].map(shortName);
  const bootstrap = view.roles.filter((r) => r.holding === 'project_admins');
  const mapped = view.roles.filter((r) => r.holding === 'mapped').length;
  return (
    <Stack space="space.200">
      <Text as="p">{C.intro}</Text>
      {view.site && (
        <IncidentProjectItem site={view.site} onRecheck={onRecheck} onUpdated={onUpdated} />
      )}
      {view.site && (
        <DemoCard
          projects={view.site.incidentProjects}
          onSettled={() => {
            // Read again in place, without the loading state, so the demo card keeps its place.
            void client.invoke('v2.setup.get', {}).then((envelope) => {
              if (envelope.ok) onUpdated(envelope.data);
            });
          }}
        />
      )}
      <Item
        title={C.profile.title}
        ok={profile.status === 'ready'}
        body={
          profile.status === 'missing'
            ? C.profile.missing
            : profile.status === 'incomplete'
              ? C.profile.incomplete(missing)
              : C.profile.ready(profile.entities.length, applying)
        }
        action={
          <Button
            onClick={() => {
              void platform.openPage(GLOBAL_PAGE, GLOBAL_ROUTES.profile);
            }}
          >
            {C.profile.open}
          </Button>
        }
      />
      <Item
        title={C.roles.title}
        ok={bootstrap.length === 0}
        body={
          bootstrap.length > 0
            ? C.roles.bootstrap(bootstrap.map((r) => SETTINGS_COPY.roleLabels[r.role]))
            : C.roles.mapped(mapped, view.roles.length)
        }
        action={<Button onClick={onMapRoles}>{C.roles.open}</Button>}
      />
      <Item
        title={C.catalogue.title}
        ok={described}
        body={
          described
            ? C.catalogue.ready(catalogue.services, catalogue.customers)
            : C.catalogue.missing
        }
        action={
          <Button
            onClick={() => {
              void platform.openPage(GLOBAL_PAGE, GLOBAL_ROUTES.catalogue);
            }}
          >
            {C.catalogue.open}
          </Button>
        }
      />
      {view.record && <RecordCard record={view.record} onUpdated={onUpdated} />}
      {view.site && <RovoItem />}
      {view.site && <AutomationItem />}
      <WorkflowGuardCard />
      <Card label={C.rules.title}>
        <Stack space="space.150">
          <Heading size="xsmall" as="h2">
            {C.rules.title}
          </Heading>
          <Text as="p" size="small">
            {C.rules.intro}
          </Text>
          <Inline>
            <Button
              onClick={() => {
                void platform.openPage(GLOBAL_PAGE, GLOBAL_ROUTES.regimes);
              }}
            >
              {C.rules.open}
            </Button>
          </Inline>
          <DataTable
            label={C.rules.title}
            columns={RULE_COLUMNS}
            items={view.regimes}
            itemKey={(regime) => regime.id}
            cardLabel={(regime) => regime.shortName}
            empty={<EmptyState title={C.rules.title} description="" />}
          />
        </Stack>
      </Card>
    </Stack>
  );
}

const RULE_COLUMNS: readonly DataColumn<Regime>[] = [
  {
    key: 'regime',
    width: 46,
    label: C.rules.columns.regime,
    render: (regime) => (
      <Box xcss={styles.text}>
        <Stack space="space.025">
          <Text as="span" weight="medium">
            {regime.shortName}
          </Text>
          <Text as="span" size="small" color="color.text.subtle">
            {regime.name}
          </Text>
        </Stack>
      </Box>
    ),
  },
  {
    key: 'jurisdiction',
    width: 14,
    label: C.rules.columns.jurisdiction,
    render: (r) => r.jurisdiction,
  },
  { key: 'version', width: 14, label: C.rules.columns.version, render: (r) => r.version },
  {
    key: 'inForce',
    width: 26,
    label: C.rules.columns.inForce,
    render: (r) => (
      <KeepDates
        text={
          r.pending
            ? COPY.regime.pending
            : r.effectiveTo !== null
              ? C.rules.until(r.effectiveFrom, r.effectiveTo)
              : C.rules.since(r.effectiveFrom)
        }
      />
    ),
  },
];
