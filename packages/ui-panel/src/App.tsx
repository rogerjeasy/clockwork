import { BOARD_CHANNEL, boardChangedSchema, type Board as BoardData } from '@clockwork/shared';
import {
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  useClient,
  useLiveUpdates,
  usePlatformContext,
  useQuery,
} from '@clockwork/ui-shared';
import { useEffect, useRef, useState } from 'react';
import { PANEL_COPY } from './copy';
import { Board } from './features/board/Board';

// ARCHITECTURE.md §13: a poll every minute without Realtime, every five with it.
const POLL_MS = 60_000;
const SAFETY_POLL_MS = 5 * 60_000;

/** The Clockwork issue panel: the Clock Board for this incident. */
export function App() {
  const query = useQuery('v1.clocks.getBoard', {});
  const client = useClient();
  const { accountId } = usePlatformContext();
  // Every action answers with the new board, so the panel updates in place.
  const [updated, setUpdated] = useState<{ board: BoardData; notice: string | null } | null>(null);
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
    },
    onEvent: (payload) => {
      const event = boardChangedSchema.safeParse(payload);
      // The actor's own panel already shows the board its action returned.
      if (event.success && event.data.by !== accountId) refresh(PANEL_COPY.done.teammate);
    },
  });

  return (
    <PageShell title={PANEL_COPY.title} density="compact">
      <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
        {(data) => (
          <Board
            board={updated?.board ?? data}
            notice={updated?.notice ?? null}
            onUpdated={update}
            onDismissNotice={() => {
              setUpdated((current) => current && { ...current, notice: null });
            }}
          />
        )}
      </QueryBoundary>
    </PageShell>
  );
}
