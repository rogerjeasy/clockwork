import type { Board as BoardData } from '@clockwork/shared';
import { LoadingSkeleton, PageShell, QueryBoundary, useQuery } from '@clockwork/ui-shared';
import { useState } from 'react';
import { PANEL_COPY } from './copy';
import { Board } from './features/board/Board';

/** The Clockwork issue panel: the Clock Board for this incident. */
export function App() {
  const query = useQuery('v1.clocks.getBoard', {});
  // Every action answers with the new board, so the panel updates in place.
  const [updated, setUpdated] = useState<{ board: BoardData; notice: string | null } | null>(null);
  return (
    <PageShell title={PANEL_COPY.title} density="compact">
      <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
        {(data) => (
          <Board
            board={updated?.board ?? data}
            notice={updated?.notice ?? null}
            onUpdated={(board, notice) => {
              setUpdated({ board, notice });
            }}
            onDismissNotice={() => {
              setUpdated((current) => current && { ...current, notice: null });
            }}
          />
        )}
      </QueryBoundary>
    </PageShell>
  );
}
