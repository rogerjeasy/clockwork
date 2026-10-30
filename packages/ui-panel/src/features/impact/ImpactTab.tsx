import {
  impactModalResultSchema,
  type Board,
  type ErrorBody,
  type ImpactView,
  type PanelDialog,
} from '@clockwork/shared';
import { LoadingSkeleton, QueryBoundary, useLiveView, usePlatform } from '@clockwork/ui-shared';
import { useState } from 'react';
import { ImpactBody } from './ImpactBody';

export interface ImpactTabProps {
  readonly board: Board;
  /** Changes with every poll and teammate signal the panel receives. */
  readonly liveVersion: number;
  /** Opens a board dialog, such as Add obligation pre-filled from a contract. */
  readonly onDialog: (dialog: PanelDialog) => void;
}

/** The Impact tab (DESIGN.md S4): live, refreshed in place (see `useLiveView`). */
export default function ImpactTab(props: ImpactTabProps) {
  const live = useLiveView('v1.impact.get', {}, props.liveVersion);
  const platform = usePlatform();
  const [refreshing, setRefreshing] = useState(false);
  // Only a refresh someone asked for reports its failure; a live one stays quiet.
  const [refreshError, setRefreshError] = useState<ErrorBody | null>(null);

  const openServices = (view: ImpactView) => {
    void platform.openModal({
      context: { v: 1, dialog: { kind: 'services' }, board: props.board, impact: view },
      size: 'medium',
      onClose: (payload) => {
        const result = impactModalResultSchema.safeParse(payload);
        if (result.success) live.replace(result.data.impact, result.data.notice);
      },
    });
  };

  return (
    <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
      {(initial) => (
        <ImpactBody
          view={live.view ?? initial}
          board={props.board}
          notice={live.notice}
          refreshing={refreshing}
          refreshError={refreshError}
          onRefresh={() => {
            setRefreshing(true);
            setRefreshError(null);
            void live.refresh().then((error) => {
              setRefreshing(false);
              setRefreshError(error);
            });
          }}
          onDismissNotice={live.dismissNotice}
          onEditServices={openServices}
          onReplaced={live.replace}
          onDialog={props.onDialog}
        />
      )}
    </QueryBoundary>
  );
}
