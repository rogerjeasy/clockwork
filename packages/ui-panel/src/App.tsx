import { BOARD_CHANNEL, boardChangedSchema, type Board as BoardData } from '@clockwork/shared';
import {
  DrillTime,
  ErrorBoundary,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  useClient,
  useLiveUpdates,
  usePlatformContext,
  useQuery,
} from '@clockwork/ui-shared';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PANEL_COPY } from './copy';
import { Board } from './features/board/Board';

// ARCHITECTURE.md §13: a poll every minute without Realtime, every five with it.
const POLL_MS = 60_000;
const SAFETY_POLL_MS = 5 * 60_000;

// Loaded only inside the Forge modal, so dialogs and form fields stay out of
// the panel's initial bundle (docs/standards/ui.md, "Performance").
const DialogSurface = lazy(() => import('./features/board/dialogs/DialogSurface'));

/**
 * The Clockwork issue panel. Forge loads the same resource into a modal for
 * dialogs; the `modal` context says which of the two this is.
 */
export function App() {
  const { modal } = usePlatformContext();
  if (modal === undefined) return <Panel />;
  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingSkeleton lines={4} />}>
        <DialogSurface modal={modal} />
      </Suspense>
    </ErrorBoundary>
  );
}

/** The Clock Board and Impact tab for this incident. */
function Panel() {
  const { accountId, issueKey } = usePlatformContext();
  const query = useQuery(
    'v1.clocks.getBoard',
    {},
    {
      cacheScope:
        accountId === undefined || issueKey === undefined ? undefined : `${accountId}|${issueKey}`,
    },
  );
  const client = useClient();
  // Every action answers with the new board, so the panel updates in place.
  const [updated, setUpdated] = useState<{ board: BoardData; notice: string | null } | null>(null);
  // Bumped by every poll, teammate signal and action of the person's own, so the
  // open tab reads again with the board: a decision binds to the facts hash the
  // Classify tab shows, which an awareness correction changes.
  const [liveVersion, setLiveVersion] = useState(0);
  // Every board the panel asks for or receives gets a number; a board older than
  // the last one shown is dropped, whatever order the answers arrive in.
  const issued = useRef(0);
  const shown = useRef(0);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const show = (sequence: number, board: BoardData, notice: string | null) => {
    if (!mounted.current || sequence <= shown.current) return;
    shown.current = sequence;
    setUpdated((current) => ({ board, notice: notice ?? current?.notice ?? null }));
  };
  const update = (board: BoardData, notice: string) => {
    issued.current += 1;
    show(issued.current, board, notice);
    setLiveVersion((version) => version + 1);
  };
  // A failed refresh keeps the board shown; the next signal or poll tries again.
  const refresh = (notice: string | null) => {
    issued.current += 1;
    const sequence = issued.current;
    void client.invoke('v1.clocks.getBoard', {}).then((envelope) => {
      if (envelope.ok) show(sequence, envelope.data, notice);
    });
  };
  useLiveUpdates({
    channel: BOARD_CHANNEL,
    pollMs: POLL_MS,
    safetyPollMs: SAFETY_POLL_MS,
    onPoll: () => {
      refresh(null);
      setLiveVersion((version) => version + 1);
    },
    onEvent: (payload) => {
      const event = boardChangedSchema.safeParse(payload);
      // The actor's own panel already shows the board its action returned.
      if (event.success && event.data.by !== accountId) {
        refresh(PANEL_COPY.done.teammate);
        setLiveVersion((version) => version + 1);
      }
    },
  });

  return (
    <PageShell title={PANEL_COPY.title} density="compact">
      <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
        {(data) => {
          const board = updated?.board ?? data;
          return (
            // A drill's panel runs on its virtual clock (F10, ADR-39).
            <DrillTime drill={board.drill} generatedAt={board.generatedAt}>
              <Board
                board={board}
                notice={updated?.notice ?? null}
                liveVersion={liveVersion}
                onUpdated={update}
                onDismissNotice={() => {
                  setUpdated((current) => current && { ...current, notice: null });
                }}
              />
            </DrillTime>
          );
        }}
      </QueryBoundary>
    </PageShell>
  );
}
