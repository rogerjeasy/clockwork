import Button from '@atlaskit/button/new';
import { Box, Show, Stack, Text } from '@atlaskit/primitives/compiled';
import type { AwarenessView, Board, ObligationState, PanelDialog } from '@clockwork/shared';
import { Card, COPY, EmptyState, focusIfAllowed, StateLozenge } from '@clockwork/ui-shared';
import Heading from '@atlaskit/heading';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PANEL_COPY } from '../../copy';
import { DeadlineRunway, LIST_ID } from './DeadlineRunway';
import { rowId } from './format';
import { byEntity, nextDeadline, type Row } from './model';
import { countdownText } from '@clockwork/ui-shared';
import { ObligationRow } from './ObligationRow';

// The timeline and its toggle load after the board (the panel's initial
// bundle budget); the list below carries the same deadlines meanwhile.
const ObligationTimeline = lazy(() =>
  import('./ObligationTimeline').then((module) => ({ default: module.ObligationTimeline })),
);

// Rows that need someone now stay open; waiting and finished ones fold away,
// so the board leads with what matters (DESIGN.md §1, "calm certainty").
const LATER: ReadonlySet<ObligationState> = new Set([
  'not_started',
  'submitted',
  'amended',
  'not_required',
]);

/** "3 open · next 3h 12m left" for one entity's group. */
function entitySummary(rows: readonly Row[], now: number): string {
  const next = nextDeadline(rows);
  const dueAt = next?.obligation.dueAt ?? null;
  const nextText =
    next && dueAt !== null && next.timing !== null
      ? countdownText({
          dueAt,
          timing: next.timing,
          now,
          ifNotifiable: next.obligation.awaitingDecision,
        })
      : null;
  const open = rows.filter((row) => !LATER.has(row.state)).length;
  return PANEL_COPY.entity.summary(open, nextText);
}

/**
 * The Clocks tab (DESIGN.md S2): the timeline from the `xs` width up, where
 * Jira's issue panel is on a laptop or wider; the next three deadlines below
 * it, where 48 columns would not read; then every obligation.
 */
export function ClockList({
  board,
  rows,
  now,
  zone,
  awareness,
  setDialog,
}: {
  readonly board: Board;
  readonly rows: readonly Row[];
  readonly now: number;
  readonly zone: string;
  readonly awareness: AwarenessView | null;
  readonly setDialog: (dialog: PanelDialog) => void;
}) {
  const [explained, setExplained] = useState<ReadonlySet<string>>(new Set());
  const [showLater, setShowLater] = useState(false);
  // A folded row is shown first, then focused once it is rendered; the click
  // that asked for it is a moment old, so the focus is still the user's.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const key = focusNext.current;
    if (key === null) return;
    focusNext.current = null;
    focusIfAllowed(document.getElementById(rowId(key)));
  });
  const select = (key: string) => {
    const row = rows.find((candidate) => candidate.obligation.key === key);
    if (row && LATER.has(row.state) && !showLater) {
      focusNext.current = key;
      setShowLater(true);
      return;
    }
    // A click handler: its gesture is in this document, so focus moves directly.
    document.getElementById(rowId(key))?.focus();
  };
  const current = rows.filter((row) => !LATER.has(row.state));
  const later = rows.filter((row) => LATER.has(row.state));
  const folded = later.length + board.upcoming.length;
  // One incident often binds several legal entities (DESIGN.md S2): each gets a
  // heading and a one-line summary once there is more than one.
  const groups = byEntity(board, [...current, ...(showLater ? later : [])]);
  const multiEntity = new Set(rows.map((row) => row.obligation.entityId)).size > 1;
  const toggle = (key: string) => {
    setExplained((open) => {
      const next = new Set(open);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <Stack space="space.200">
      <Show below="xs">
        <DeadlineRunway rows={rows} now={now} />
      </Show>
      <Show above="xs">
        <Suspense fallback={null}>
          <ObligationTimeline
            board={board}
            rows={rows}
            now={now}
            zone={zone}
            awareness={awareness}
            onSelect={select}
          />
        </Suspense>
      </Show>
      {rows.length === 0 && board.upcoming.length === 0 ? (
        <EmptyState title={PANEL_COPY.empty.title} description={PANEL_COPY.empty.description} />
      ) : (
        <Box id={LIST_ID} as="section" aria-label={PANEL_COPY.title}>
          <Stack space="space.100">
            {groups.map((group) => (
              <Stack key={group.id ?? 'none'} space="space.100">
                {multiEntity && (
                  <Box as="header">
                    <Heading size="xsmall" as="h3">
                      {group.name ?? PANEL_COPY.entity.unassigned}
                    </Heading>
                    <Text as="p" size="small" color="color.text.subtle">
                      {entitySummary(group.rows, now)}
                    </Text>
                  </Box>
                )}
                {group.rows.map((row) => (
                  <ObligationRow
                    key={row.obligation.key}
                    row={row}
                    board={board}
                    now={now}
                    zone={zone}
                    explained={explained.has(row.obligation.key)}
                    onToggleExplain={() => {
                      toggle(row.obligation.key);
                    }}
                    onDecide={() => {
                      setDialog({ kind: 'decision', regimeId: row.obligation.regime.id });
                    }}
                    onChangeDecision={() => {
                      setDialog({ kind: 'decision', regimeId: row.obligation.regime.id });
                    }}
                    onExtend={() => {
                      setDialog({ kind: 'extend', obligationKey: row.obligation.key });
                    }}
                    onPause={() => {
                      setDialog({ kind: 'pause', obligationKey: row.obligation.key });
                    }}
                    onResume={() => {
                      setDialog({ kind: 'resume', obligationKey: row.obligation.key });
                    }}
                    onRecordSubmission={() => {
                      setDialog({ kind: 'submit', obligationKey: row.obligation.key });
                    }}
                  />
                ))}
              </Stack>
            ))}
            {folded > 0 && (
              <Box>
                <Button
                  appearance="subtle"
                  aria-expanded={showLater}
                  onClick={() => {
                    setShowLater((open) => !open);
                  }}
                >
                  {showLater ? PANEL_COPY.list.hideLater : PANEL_COPY.list.showLater(folded)}
                </Button>
              </Box>
            )}
            {(showLater ? board.upcoming : []).map((regime) => (
              <Card key={regime.regimeId} quiet label={`${regime.shortName} · ${regime.name}`}>
                <Stack space="space.050">
                  <StateLozenge state="upcoming" />
                  <Text as="p" weight="medium">
                    {regime.shortName} · {regime.name}
                  </Text>
                  <Text as="p" size="small" color="color.text.subtle">
                    {regime.pending
                      ? COPY.regime.pending
                      : regime.reason === 'not_in_force'
                        ? PANEL_COPY.upcoming.notInForce(regime.effectiveFrom)
                        : PANEL_COPY.upcoming.notModelled}
                  </Text>
                </Stack>
              </Card>
            ))}
          </Stack>
        </Box>
      )}
    </Stack>
  );
}
