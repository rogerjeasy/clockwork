import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import type { OutputOf, RegimeHere } from '@clockwork/shared';
import {
  COPY,
  DataTable,
  EmptyState,
  focusIfAllowed,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  useQuery,
  type DataColumn,
} from '@clockwork/ui-shared';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { REGIMES_COPY } from '../../copy';
import { KeepDates } from '../KeepDates';

const RegimeDetail = lazy(() =>
  import('./RegimeDetail').then((m) => ({ default: m.RegimeDetail })),
);

const C = REGIMES_COPY;
const styles = cssMap({ text: { minWidth: '0', overflowWrap: 'anywhere' } });

type List = OutputOf<'v1.regimes.list'>;
type Row = List['regimes'][number];

/** What a regime does for the site's entities (L3), as one sentence or two. */
export function hereText(
  here: RegimeHere,
  view: { readonly profile: boolean; readonly entities: List['entities'] },
): string[] {
  if (!view.profile) return [C.here.noProfile];
  const name = (id: string) => view.entities.find((e) => e.id === id)?.name ?? id;
  const dated = here.upcoming.filter((u) => u.pending !== true);
  const pending = here.upcoming.filter((u) => u.pending === true).map((u) => name(u.entityId));
  const dates = [...new Set(dated.map((u) => u.effectiveFrom))];
  const lines = [
    ...(here.appliesTo.length > 0 ? [C.here.applies(here.appliesTo.map(name))] : []),
    ...dates.map((date) =>
      C.here.upcoming(
        dated.filter((u) => u.effectiveFrom === date).map((u) => name(u.entityId)),
        date,
      ),
    ),
    ...(pending.length > 0 ? [C.here.pending(pending)] : []),
  ];
  return lines.length > 0 ? lines : [C.here.none];
}

/** Apps › Clockwork › Regime library (F1.3): every regime, then one in plain words. */
export function RegimesPage() {
  const query = useQuery('v1.regimes.list', {});
  const [selected, setSelected] = useState<string | null>(null);
  // The regime last opened, so going back returns focus to its button.
  const [returnTo, setReturnTo] = useState<string | null>(null);
  return (
    <PageShell title={C.title} density="comfortable">
      {selected === null ? (
        <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
          {(view) => (
            <Regimes
              view={view}
              focusId={returnTo}
              onOpen={(id) => {
                setReturnTo(id);
                setSelected(id);
              }}
            />
          )}
        </QueryBoundary>
      ) : (
        <Suspense fallback={<LoadingSkeleton lines={4} />}>
          <RegimeDetail
            id={selected}
            onBack={() => {
              setSelected(null);
            }}
          />
        </Suspense>
      )}
    </PageShell>
  );
}

function Regimes({
  view,
  focusId,
  onOpen,
}: {
  readonly view: List;
  readonly focusId: string | null;
  readonly onOpen: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const regime = view.regimes.find((r) => r.id === focusId);
    if (!regime || !container.current) return;
    // The table and the phone cards both hold the button; focus the one on screen.
    const buttons = [
      ...container.current.querySelectorAll<HTMLButtonElement>(
        `button[aria-label="${C.openLabel(regime.shortName)}"]`,
      ),
    ];
    focusIfAllowed(buttons.find((b) => b.getClientRects().length > 0) ?? buttons[0] ?? null);
  }, [focusId, view.regimes]);
  const columns: readonly DataColumn<Row>[] = [
    {
      key: 'regime',
      width: 30,
      label: C.columns.regime,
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
      width: 10,
      label: C.columns.jurisdiction,
      render: (r) => r.jurisdiction,
    },
    { key: 'version', width: 10, label: C.columns.version, render: (r) => r.version },
    {
      key: 'inForce',
      width: 14,
      label: C.columns.inForce,
      render: (r) => (
        <KeepDates
          text={
            r.pending
              ? COPY.regime.pending
              : r.effectiveTo === null
                ? C.since(r.effectiveFrom)
                : C.between(r.effectiveFrom, r.effectiveTo)
          }
        />
      ),
    },
    {
      key: 'here',
      width: 26,
      label: C.columns.here,
      render: (r) => (
        <Box xcss={styles.text}>
          <Stack space="space.025">
            {hereText(r.here, view).map((line) => (
              <Text key={line} as="span" size="small">
                {line}
              </Text>
            ))}
          </Stack>
        </Box>
      ),
    },
    {
      key: 'open',
      width: 10,
      label: C.open,
      render: (r) => (
        <Button
          aria-label={C.openLabel(r.shortName)}
          onClick={() => {
            onOpen(r.id);
          }}
        >
          {C.open}
        </Button>
      ),
    },
  ];
  return (
    <Box ref={container}>
      <Stack space="space.200">
        <Text as="p">{C.intro}</Text>
        <Text as="p" size="small" color="color.text.subtle">
          {C.readOnly}
        </Text>
        <DataTable
          label={C.title}
          columns={columns}
          items={view.regimes}
          itemKey={(r) => r.id}
          cardLabel={(r) => r.shortName}
          empty={<EmptyState title={C.none} description={C.readOnly} />}
        />
      </Stack>
    </Box>
  );
}
