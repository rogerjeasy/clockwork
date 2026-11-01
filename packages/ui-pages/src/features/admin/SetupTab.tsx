import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { SetupView } from '@clockwork/shared';
import {
  Card,
  DataTable,
  EmptyState,
  QueryBoundary,
  StatusIcon,
  usePlatform,
  useQuery,
  type DataColumn,
} from '@clockwork/ui-shared';
import type { ReactNode } from 'react';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY.setup;
/** The global page's manifest key, whose `profile` subpage holds the editor. */
export const GLOBAL_PAGE = 'cw-global-page';

const styles = cssMap({
  tab: { paddingBlockStart: token('space.200') },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  grow: { flexGrow: 1, minWidth: '0' },
});

type Regime = SetupView['regimes'][number];

/** The setup checklist (F1.1 P10, DESIGN.md S11): each item, its state, and where to fix it. */
export function SetupTab(props: { readonly onMapRoles: () => void }) {
  const query = useQuery('v1.setup.get', {});
  return (
    <Box xcss={styles.tab}>
      <QueryBoundary query={query}>
        {(view) => <Setup view={view} onMapRoles={props.onMapRoles} />}
      </QueryBoundary>
    </Box>
  );
}

function Setup({ view, onMapRoles }: { view: SetupView; onMapRoles: () => void }) {
  const platform = usePlatform();
  const shortName = (id: string) => view.regimes.find((r) => r.id === id)?.shortName ?? id;
  const { profile, catalogue } = view;
  const missing = profile.readiness.reduce((sum, r) => sum + r.missing.length, 0);
  const applying = [...new Set(profile.readiness.flatMap((r) => r.applies))].map(shortName);
  const bootstrap = view.roles.filter((r) => r.holding === 'project_admins');
  const mapped = view.roles.filter((r) => r.holding === 'mapped').length;
  return (
    <Stack space="space.200">
      <Text as="p">{C.intro}</Text>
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
              void platform.openPage(GLOBAL_PAGE, 'profile');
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
        ok={catalogue !== null}
        body={
          catalogue === null
            ? C.catalogue.missing
            : C.catalogue.ready(catalogue.services, catalogue.customers)
        }
        action={
          <Button
            onClick={() => {
              void platform.openPage(GLOBAL_PAGE, 'catalogue');
            }}
          >
            {C.catalogue.open}
          </Button>
        }
      />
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
                void platform.openPage(GLOBAL_PAGE, 'regimes');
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
    render: (r) =>
      r.effectiveTo !== null
        ? C.rules.until(r.effectiveFrom, r.effectiveTo)
        : C.rules.since(r.effectiveFrom),
  },
];

function Item(props: {
  readonly title: string;
  readonly ok: boolean;
  readonly body: string;
  readonly action?: ReactNode;
}) {
  return (
    <Card label={props.title}>
      {/* The icon keeps its column; the text and the action stack beside it at every width. */}
      <Inline space="space.150" alignBlock="start">
        <StatusIcon ok={props.ok} label={props.ok ? C.status.ok : C.status.missing} />
        <Box xcss={styles.grow}>
          <Stack space="space.100">
            <Heading size="xsmall" as="h2">
              {props.title}
            </Heading>
            <Box xcss={styles.text}>
              <Text as="p">{props.body}</Text>
            </Box>
            {props.action !== undefined && <Box>{props.action}</Box>}
          </Stack>
        </Box>
      </Inline>
    </Card>
  );
}
