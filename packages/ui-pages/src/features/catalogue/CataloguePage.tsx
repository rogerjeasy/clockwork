import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { token } from '@atlaskit/tokens';
import type { CatalogueView } from '@clockwork/shared';
import {
  CRITICALITY_LABELS,
  DATA_CATEGORY_LABELS,
  EMPTY_CATALOGUE,
  type CatalogueContract,
  type CatalogueCustomer,
  type CatalogueService,
} from '@clockwork/shared/impact';
import { formatDual } from '@clockwork/shared/time';
import {
  DataTable,
  EmptyState,
  focusIfAllowed,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  useLiveView,
  usePlatformContext,
  WrappingTabs,
  type DataColumn,
} from '@clockwork/ui-shared';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { CATALOGUE_COPY } from '../../copy';
import { contractName } from './model';

// Forms load only when someone edits: most visitors only read.
const ServiceForm = lazy(() => import('./ServiceForm').then((m) => ({ default: m.ServiceForm })));
const CustomerForm = lazy(() =>
  import('./CustomerForm').then((m) => ({ default: m.CustomerForm })),
);
const ContractForm = lazy(() =>
  import('./ContractForm').then((m) => ({ default: m.ContractForm })),
);
const CatalogueHistory = lazy(() =>
  import('./CatalogueHistory').then((m) => ({ default: m.CatalogueHistory })),
);

const C = CATALOGUE_COPY;
const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  panel: { paddingBlockStart: token('space.200') },
});

const ITEMS = ['service', 'customer', 'contract'] as const;
type Item = (typeof ITEMS)[number];
/** What is being edited: an item of a kind, by id, or a new one (null). */
interface Editing {
  readonly item: Item;
  readonly id: string | null;
}

/** Apps › Clockwork › Services and customers (F1.2): the impact catalogue, read by all. */
export function CataloguePage() {
  const live = useLiveView('v1.catalogue.get', {}, 0);
  return (
    <PageShell title={C.title} density="comfortable">
      <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
        {() =>
          live.view && (
            <Catalogue
              view={live.view}
              notice={live.notice}
              onDone={(view, notice) => {
                live.replace(view, notice);
              }}
              onDismiss={live.dismissNotice}
              onReload={() => {
                void live.refresh();
              }}
            />
          )
        }
      </QueryBoundary>
    </PageShell>
  );
}

function Catalogue(props: {
  readonly view: CatalogueView;
  readonly notice: string | null;
  readonly onDone: (view: CatalogueView, notice: string) => void;
  readonly onDismiss: () => void;
  readonly onReload: () => void;
}) {
  const { view } = props;
  // A saved change moves focus to its notice, as the form that held it is gone.
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.notice !== null) focusIfAllowed(noticeRef.current);
  }, [props.notice]);
  const { timezone, locale } = usePlatformContext();
  const [tab, setTab] = useState<Item>('service');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [history, setHistory] = useState(false);
  const catalogue = view.catalogue ?? EMPTY_CATALOGUE;
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const who =
    view.people.find((person) => person.accountId === view.changed?.by)?.displayName ?? C.someone;
  const edit = (item: Item, id: string | null) => {
    props.onDismiss();
    setEditing({ item, id });
  };
  const formFor = (item: Item): ReactNode => {
    if (editing?.item !== item) return null;
    const shared = {
      view,
      catalogue,
      onCancel: () => {
        setEditing(null);
      },
      onDone: (next: CatalogueView, notice: string) => {
        setEditing(null);
        props.onDone(next, notice);
      },
      onReload: () => {
        setEditing(null);
        props.onReload();
      },
    };
    const find = <T extends { readonly id: string }>(items: readonly T[]) =>
      items.find((i) => i.id === editing.id) ?? null;
    return (
      <Suspense fallback={<LoadingSkeleton lines={4} />}>
        {item === 'service' ? (
          <ServiceForm key={editing.id ?? 'new'} {...shared} service={find(catalogue.services)} />
        ) : item === 'customer' ? (
          <CustomerForm
            key={editing.id ?? 'new'}
            {...shared}
            customer={find(catalogue.customers)}
          />
        ) : (
          <ContractForm
            key={editing.id ?? 'new'}
            {...shared}
            contract={find(catalogue.contracts)}
          />
        )}
      </Suspense>
    );
  };
  const editColumn = <T extends { readonly id: string }>(
    item: Item,
    name: (value: T) => string,
  ): DataColumn<T>[] =>
    view.canEdit && editing === null
      ? [
          {
            key: 'edit',
            width: 10,
            label: C.edit,
            render: (value) => (
              <Button
                aria-label={C.editLabel(name(value))}
                onClick={() => {
                  edit(item, value.id);
                }}
              >
                {C.edit}
              </Button>
            ),
          },
        ]
      : [];

  const services: DataColumn<CatalogueService>[] = [
    { key: 'name', width: 26, label: C.columns.service, render: (s) => <Wrap>{s.name}</Wrap> },
    {
      key: 'criticality',
      width: 12,
      label: C.columns.criticality,
      render: (s) => CRITICALITY_LABELS[s.criticality],
    },
    {
      key: 'data',
      width: 24,
      label: C.columns.data,
      render: (s) => (
        <Wrap>
          {s.dataCategories.map((d) => DATA_CATEGORY_LABELS[d].label).join(', ') || C.none}
        </Wrap>
      ),
    },
    {
      key: 'entities',
      width: 18,
      label: C.columns.providedBy,
      render: (s) => (
        <Wrap>
          {s.entityIds.map((id) => view.entities.find((e) => e.id === id)?.name ?? id).join(', ') ||
            C.none}
        </Wrap>
      ),
    },
    {
      key: 'customers',
      width: 10,
      label: C.columns.customers,
      render: (s) => C.customersCount(s.customerIds.length),
    },
    ...editColumn<CatalogueService>('service', (s) => s.name),
  ];
  const customers: DataColumn<CatalogueCustomer>[] = [
    { key: 'name', width: 36, label: C.columns.customer, render: (c) => <Wrap>{c.name}</Wrap> },
    {
      key: 'country',
      width: 24,
      label: C.columns.country,
      render: (c) => (c.country === null ? C.noCountry : (countries.of(c.country) ?? c.country)),
    },
    {
      key: 'org',
      width: 30,
      label: C.columns.organization,
      render: (c) => (c.orgId === null ? C.notLinked : `#${c.orgId}`),
    },
    ...editColumn<CatalogueCustomer>('customer', (c) => c.name),
  ];
  const contracts: DataColumn<CatalogueContract>[] = [
    {
      key: 'clause',
      width: 30,
      label: C.columns.contract,
      render: (c) => <Wrap>{contractName(catalogue, c)}</Wrap>,
    },
    { key: 'notice', width: 14, label: C.columns.notice, render: (c) => C.hours(c.noticeHours) },
    {
      key: 'trigger',
      width: 46,
      label: C.columns.trigger,
      render: (c) => <Wrap>{c.trigger}</Wrap>,
    },
    ...editColumn<CatalogueContract>('contract', (c) => contractName(catalogue, c)),
  ];

  const panel = (item: Item, table: ReactNode, disabledAdd = false): ReactNode => (
    <Box xcss={styles.panel}>
      <Stack space="space.200">
        {view.canEdit && editing === null && !disabledAdd && (
          <Inline>
            <Button
              appearance="primary"
              onClick={() => {
                edit(item, null);
              }}
            >
              {C.add[item]}
            </Button>
          </Inline>
        )}
        {formFor(item)}
        {table}
      </Stack>
    </Box>
  );

  return (
    <Stack space="space.200">
      <Text as="p">{C.intro}</Text>
      {!view.canEdit && (
        <Text as="p" color="color.text.subtle">
          {C.readOnly}
        </Text>
      )}
      {props.notice !== null && (
        <Box ref={noticeRef} tabIndex={-1}>
          <SectionMessage appearance="success">
            <Text as="p">{props.notice}</Text>
          </SectionMessage>
        </Box>
      )}
      {view.changed && (
        <Text as="p" size="small" color="color.text.subtle">
          {view.changed.by === null
            ? C.neverChanged
            : C.changed(who, formatDual(view.changed.at, timezone))}
        </Text>
      )}
      {view.catalogue === null && !view.canEdit ? (
        <EmptyState {...C.empty} />
      ) : (
        // Three tabs with counts do not fit a 280 px page on one row; the list wraps.
        <WrappingTabs
          id="catalogue-tabs"
          label={C.tabs.label}
          selected={tab}
          onChange={(next) => {
            // Each tab holds its own form; one left open on another tab would vanish.
            setTab(ITEMS.find((item) => item === next) ?? 'service');
            setEditing(null);
          }}
          tabs={[
            {
              id: 'service',
              label: C.tabs.services(catalogue.services.length),
              content: panel(
                'service',
                <DataTable
                  label={C.columns.service}
                  columns={services}
                  items={catalogue.services}
                  itemKey={(s) => s.id}
                  cardLabel={(s) => s.name}
                  empty={<EmptyState title={C.empties.services} description="" />}
                />,
              ),
            },
            {
              id: 'customer',
              label: C.tabs.customers(catalogue.customers.length),
              content: panel(
                'customer',
                <DataTable
                  label={C.columns.customer}
                  columns={customers}
                  items={catalogue.customers}
                  itemKey={(c) => c.id}
                  cardLabel={(c) => c.name}
                  empty={<EmptyState title={C.empties.customers} description="" />}
                />,
              ),
            },
            {
              id: 'contract',
              label: C.tabs.contracts(catalogue.contracts.length),
              content: panel(
                'contract',
                <DataTable
                  label={C.columns.contract}
                  columns={contracts}
                  items={catalogue.contracts}
                  itemKey={(c) => c.id}
                  cardLabel={(c) => contractName(catalogue, c)}
                  empty={<EmptyState title={C.empties.contracts} description="" />}
                />,
                // A clause names its customer, so there are none to add before customers exist.
                catalogue.customers.length === 0,
              ),
            },
          ]}
        />
      )}
      {view.changed && (
        <Inline>
          <Button
            appearance="subtle"
            aria-expanded={history}
            onClick={() => {
              setHistory(!history);
            }}
          >
            {history ? C.hideHistory : C.history}
          </Button>
        </Inline>
      )}
      {history && (
        <Suspense fallback={<LoadingSkeleton lines={3} />}>
          {/* Keyed by the version shown, so a change reloads the history. */}
          <CatalogueHistory key={view.changed?.version ?? 0} />
        </Suspense>
      )}
    </Stack>
  );
}

function Wrap({ children }: { readonly children: ReactNode }) {
  return <Box xcss={styles.text}>{children}</Box>;
}
