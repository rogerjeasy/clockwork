import {
  impactModalResultSchema,
  type Board,
  type ErrorBody,
  type ImpactView,
  type PanelDialog,
} from '@clockwork/shared';
import {
  LoadingSkeleton,
  QueryBoundary,
  useClient,
  usePlatform,
  useQuery,
} from '@clockwork/ui-shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImpactBody } from './ImpactBody';

export interface ImpactTabProps {
  readonly board: Board;
  /** Changes with every poll and teammate signal the panel receives. */
  readonly liveVersion: number;
  /** Opens a board dialog, such as Add obligation pre-filled from a contract. */
  readonly onDialog: (dialog: PanelDialog) => void;
}

interface Shown {
  readonly view: ImpactView;
  readonly notice: string | null;
}

/**
 * The Impact tab (DESIGN.md S4). It loads once, then refreshes in place: the
 * last view stays on screen while a newer one is fetched, and a view older
 * than the one shown is dropped, whatever order answers arrive in.
 */
export default function ImpactTab(props: ImpactTabProps) {
  const query = useQuery('v1.impact.get', {});
  const client = useClient();
  const platform = usePlatform();
  const [shown, setShown] = useState<Shown | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Only a refresh someone asked for reports its failure; a live one stays quiet.
  const [refreshError, setRefreshError] = useState<ErrorBody | null>(null);
  const issued = useRef(0);
  const latest = useRef(0);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const show = useCallback((sequence: number, view: ImpactView, notice: string | null) => {
    if (!mounted.current || sequence <= latest.current) return;
    latest.current = sequence;
    setShown({ view, notice });
  }, []);
  const replace = (view: ImpactView, notice: string | null) => {
    issued.current += 1;
    show(issued.current, view, notice);
  };
  // A failed refresh keeps the view shown; the next signal or poll tries again.
  const refresh = useCallback(() => {
    issued.current += 1;
    const sequence = issued.current;
    return client.invoke('v1.impact.get', {}).then((envelope) => {
      if (envelope.ok) show(sequence, envelope.data, null);
      return envelope.ok ? null : envelope.error;
    });
  }, [client, show]);

  const { liveVersion } = props;
  useEffect(() => {
    // The first render is the initial load; later versions are live refreshes.
    if (liveVersion > 0) void refresh();
  }, [liveVersion, refresh]);

  const openServices = (view: ImpactView) => {
    void platform.openModal({
      context: { v: 1, dialog: { kind: 'services' }, board: props.board, impact: view },
      size: 'medium',
      onClose: (payload) => {
        const result = impactModalResultSchema.safeParse(payload);
        if (result.success) replace(result.data.impact, result.data.notice);
      },
    });
  };

  return (
    <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
      {(initial) => (
        <ImpactBody
          view={shown?.view ?? initial}
          board={props.board}
          notice={shown?.notice ?? null}
          refreshing={refreshing}
          refreshError={refreshError}
          onRefresh={() => {
            setRefreshing(true);
            setRefreshError(null);
            void refresh().then((error) => {
              if (!mounted.current) return;
              setRefreshing(false);
              setRefreshError(error);
            });
          }}
          onDismissNotice={() => {
            setShown((current) => current && { ...current, notice: null });
          }}
          onEditServices={openServices}
          onReplaced={replace}
          onDialog={props.onDialog}
        />
      )}
    </QueryBoundary>
  );
}
