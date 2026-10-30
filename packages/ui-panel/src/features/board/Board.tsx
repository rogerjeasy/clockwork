import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { Board as BoardData, ObligationState } from '@clockwork/shared';
import {
  DegradedBanner,
  EmptyState,
  StateLozenge,
  useNow,
  usePlatform,
  usePlatformContext,
} from '@clockwork/ui-shared';
import { lazy, Suspense, useMemo, useState } from 'react';
import { PANEL_COPY } from '../../copy';
import { DeadlineRunway, LIST_ID } from './DeadlineRunway';
import { liveRows } from './model';
import { Notice } from './Notice';
import { SetupState } from './SetupState';
import { ObligationRow } from './ObligationRow';
import { SummaryStrip } from './SummaryStrip';

// Dialogs load on first use, keeping modals and form fields out of the panel's
// initial bundle (docs/standards/ui.md, "Performance").
const RecordDecisionDialog = lazy(() => import('./dialogs/RecordDecisionDialog'));
const ExtendDialog = lazy(() => import('./dialogs/ExtendDialog'));
const PauseDialog = lazy(() => import('./dialogs/PauseDialog'));
const AddObligationDialog = lazy(() => import('./dialogs/AddObligationDialog'));

// Rows that need someone now stay open; waiting and finished ones fold away,
// so the board leads with what matters (DESIGN.md §1, "calm certainty").
const LATER: ReadonlySet<ObligationState> = new Set([
  'not_started',
  'submitted',
  'amended',
  'not_required',
]);

const styles = cssMap({
  upcoming: {
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    backgroundColor: token('color.background.neutral.subtle'),
    minWidth: '0',
  },
});

/** Which dialog is open, and for which obligation or regime. */
export type Dialog =
  | { readonly kind: 'decision'; readonly regimeId?: string }
  | { readonly kind: 'extend' | 'pause' | 'resume'; readonly obligationKey: string }
  | { readonly kind: 'manual' };

export interface BoardProps {
  readonly board: BoardData;
  /** Replaces the board after an action, with a note of what changed. */
  readonly onUpdated: (board: BoardData, notice: string) => void;
  readonly notice: string | null;
  readonly onDismissNotice: () => void;
}

/** The Clock Board: summary strip, runway and every obligation (DESIGN.md S1–S2). */
export function Board({ board, onUpdated, notice, onDismissNotice }: BoardProps) {
  const { timezone: zone } = usePlatformContext();
  // One shared timer drives every countdown on the surface. Every second, not
  // every minute: a minute-precision countdown that lags would overstate the
  // time left.
  const clientNow = useNow(1000);
  const platform = usePlatform();
  // Correct a device clock that is clearly wrong. Below a minute the gap is
  // mostly network latency, and correcting it would show more time than is left.
  const skew = useMemo(() => {
    const offset = Date.parse(board.generatedAt) - platform.now();
    return Math.abs(offset) > 60_000 ? offset : 0;
  }, [board.generatedAt, platform]);
  const now = clientNow + skew;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [explained, setExplained] = useState<ReadonlySet<string>>(new Set());
  const [showLater, setShowLater] = useState(false);

  if (board.profile.status === 'missing') return <SetupState board={board} onUpdated={onUpdated} />;

  const rows = liveRows(board, now);
  const current = rows.filter((row) => !LATER.has(row.state));
  const later = rows.filter((row) => LATER.has(row.state));
  const folded = later.length + board.upcoming.length;
  const toggle = (key: string) => {
    setExplained((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const close = () => {
    setDialog(null);
  };
  const updated = (next: BoardData, message: string) => {
    onUpdated(next, message);
  };

  return (
    <Stack space="space.200">
      {board.degraded.includes('people') && (
        <DegradedBanner
          title={PANEL_COPY.degraded.peopleTitle}
          body={PANEL_COPY.degraded.peopleBody}
        />
      )}
      {notice !== null && <Notice text={notice} onDismiss={onDismissNotice} />}
      <SummaryStrip
        board={board}
        rows={rows}
        now={now}
        zone={zone}
        onRecordDecision={() => {
          setDialog({ kind: 'decision' });
        }}
        onAddObligation={() => {
          setDialog({ kind: 'manual' });
        }}
      />
      <DeadlineRunway rows={rows} now={now} zone={zone} />
      {rows.length === 0 && board.upcoming.length === 0 ? (
        <EmptyState title={PANEL_COPY.empty.title} description={PANEL_COPY.empty.description} />
      ) : (
        <Box id={LIST_ID} as="section" aria-label={PANEL_COPY.title}>
          <Stack space="space.100">
            {[...current, ...(showLater ? later : [])].map((row) => (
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
              />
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
              <Box
                key={regime.regimeId}
                as="article"
                aria-label={`${regime.shortName} · ${regime.name}`}
                xcss={styles.upcoming}
              >
                <Stack space="space.050">
                  <StateLozenge state="upcoming" />
                  <Text as="p" weight="medium">
                    {regime.shortName} · {regime.name}
                  </Text>
                  <Text as="p" size="small" color="color.text.subtle">
                    {regime.reason === 'not_in_force'
                      ? PANEL_COPY.upcoming.notInForce(regime.effectiveFrom)
                      : PANEL_COPY.upcoming.notModelled}
                  </Text>
                </Stack>
              </Box>
            ))}
          </Stack>
        </Box>
      )}
      <Suspense fallback={null}>
        {dialog?.kind === 'decision' && (
          <RecordDecisionDialog
            board={board}
            regimeId={dialog.regimeId}
            onClose={close}
            onDone={updated}
          />
        )}
        {dialog?.kind === 'extend' && (
          <ExtendDialog
            board={board}
            obligationKey={dialog.obligationKey}
            onClose={close}
            onDone={updated}
          />
        )}
        {(dialog?.kind === 'pause' || dialog?.kind === 'resume') && (
          <PauseDialog
            board={board}
            obligationKey={dialog.obligationKey}
            resume={dialog.kind === 'resume'}
            onClose={close}
            onDone={updated}
          />
        )}
        {dialog?.kind === 'manual' && <AddObligationDialog onClose={close} onDone={updated} />}
      </Suspense>
    </Stack>
  );
}
