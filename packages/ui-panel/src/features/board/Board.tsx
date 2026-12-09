import { Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import {
  panelModalResultSchema,
  type AwarenessView,
  type Board as BoardData,
  type PanelDialog,
} from '@clockwork/shared';
import {
  DegradedBanner,
  DrillBanner,
  LoadingSkeleton,
  useNow,
  usePlatform,
  usePlatformContext,
  useQuery,
} from '@clockwork/ui-shared';
import { lazy, Suspense, useMemo } from 'react';
import { PANEL_COPY } from '../../copy';
import { AwarenessLine } from './AwarenessLine';
import { ClockList } from './ClockList';
import { liveRows } from './model';
import { Notice } from './Notice';
import { PanelTabs } from './PanelTabs';
import { SetupState } from './SetupState';
import { SummaryStrip } from './SummaryStrip';

// Code-split per tab (docs/standards/ui.md, "Performance"): the Classify and
// Impact tabs' code loads the first time someone opens them.
const ClassifyTab = lazy(() => import('../classify/ClassifyTab'));
const ImpactTab = lazy(() => import('../impact/ImpactTab'));
const DraftsTab = lazy(() => import('../drafts/DraftsTab'));
const EvidenceTab = lazy(() => import('../evidence/EvidenceTab'));

export interface BoardProps {
  readonly board: BoardData;
  /** Replaces the board after an action, with a note of what changed. */
  readonly onUpdated: (board: BoardData, notice: string) => void;
  readonly notice: string | null;
  readonly onDismissNotice: () => void;
  /** Counts live signals and polls, so the Impact tab refreshes with the board. */
  readonly liveVersion: number;
}

/** The incident panel: summary strip, then the Clocks and Impact tabs (DESIGN.md S1–S4). */
export function Board(props: BoardProps) {
  if (props.board.profile.status === 'missing') {
    return <SetupState board={props.board} onUpdated={props.onUpdated} />;
  }
  return <ClockBoard {...props} />;
}

function ClockBoard({ board, onUpdated, notice, onDismissNotice, liveVersion }: BoardProps) {
  const { timezone: zone } = usePlatformContext();
  // One shared timer drives every countdown on the surface. Every second, not
  // every minute: a minute-precision countdown that lags would overstate the
  // time left.
  const clientNow = useNow(1000);
  const platform = usePlatform();
  // Correct a device clock that is clearly wrong. Below a minute the gap is
  // mostly network latency, and correcting it would show more time than is left.
  // A drill's clock is corrected in real time by `DrillTime` (ADR-39).
  const skew = useMemo(() => {
    const offset = Date.parse(board.generatedAt) - platform.now();
    return !board.drill && Math.abs(offset) > 60_000 ? offset : 0;
  }, [board.generatedAt, board.drill, platform]);
  const now = clientNow + skew;
  // Read again whenever the incident changes. The awareness line and the
  // timeline's ghosts both show this one review.
  const awareness = useQuery(
    'v1.awareness.get',
    {},
    { refresh: `${String(liveVersion)}|${board.awareness.at}` },
  );

  const rows = liveRows(board, now);
  // Dialogs open in a Forge modal over the whole Jira page, not inside this
  // narrow iframe. The modal hands back the new board when an action succeeds.
  const setDialog = (dialog: PanelDialog, awareness?: AwarenessView) => {
    void platform.openModal({
      context: { v: 1, dialog, board, ...(awareness && { awareness }) },
      // Medium (600 px, 520 px tall) fits a small laptop screen; a long form
      // scrolls above its pinned buttons. Large would push them off-screen.
      size: 'medium',
      onClose: (payload) => {
        const result = panelModalResultSchema.safeParse(payload);
        if (result.success) onUpdated(result.data.board, result.data.notice);
      },
    });
  };

  return (
    <Stack space="space.200">
      {board.drill && <DrillBanner drill={board.drill} zone={zone} />}
      {board.degraded.includes('people') && (
        <DegradedBanner
          title={PANEL_COPY.degraded.peopleTitle}
          body={PANEL_COPY.degraded.peopleBody}
        />
      )}
      {notice !== null && <Notice text={notice} onDismiss={onDismissNotice} />}
      {board.closedWithOpen && (
        <SectionMessage
          appearance="warning"
          title={PANEL_COPY.closedWithOpen.title}
          headingLevel="h3"
        >
          <Text as="p">{PANEL_COPY.closedWithOpen.body(board.closedWithOpen.open)}</Text>
        </SectionMessage>
      )}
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
        awareness={
          <AwarenessLine
            query={awareness}
            fallbackAt={board.awareness.at}
            zone={zone}
            onReview={(view) => {
              setDialog({ kind: 'awareness' }, view);
            }}
          />
        }
      />
      <PanelTabs
        clocks={
          <ClockList
            board={board}
            rows={rows}
            now={now}
            zone={zone}
            awareness={awareness.status === 'success' ? awareness.data : null}
            setDialog={setDialog}
          />
        }
        classify={
          <Suspense fallback={<LoadingSkeleton lines={4} />}>
            <ClassifyTab board={board} liveVersion={liveVersion} onBoardUpdated={onUpdated} />
          </Suspense>
        }
        impact={
          <Suspense fallback={<LoadingSkeleton lines={4} />}>
            <ImpactTab board={board} liveVersion={liveVersion} onDialog={setDialog} />
          </Suspense>
        }
        {...(board.access.can.draft === true && {
          drafts: (
            <Suspense fallback={<LoadingSkeleton lines={4} />}>
              <DraftsTab board={board} liveVersion={liveVersion} onDialog={setDialog} />
            </Suspense>
          ),
        })}
        {...(board.access.can.evidence === true && {
          evidence: (
            <Suspense fallback={<LoadingSkeleton lines={4} />}>
              <EvidenceTab liveVersion={liveVersion} />
            </Suspense>
          ),
        })}
      />
    </Stack>
  );
}
