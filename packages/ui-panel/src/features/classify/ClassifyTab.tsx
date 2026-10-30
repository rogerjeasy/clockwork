import { Stack } from '@atlaskit/primitives/compiled';
import {
  classifyModalResultSchema,
  panelModalResultSchema,
  type Board,
  type ClassifyView,
  type PanelDialog,
} from '@clockwork/shared';
import {
  EmptyState,
  LoadingSkeleton,
  QueryBoundary,
  useLiveView,
  usePlatform,
} from '@clockwork/ui-shared';
import { CLASSIFY_COPY } from '../../copy';
import { Notice } from '../board/Notice';
import { FactsSection } from './FactsSection';
import type { KnownFactKey } from './format';
import { RegimeCard } from './RegimeCard';

const C = CLASSIFY_COPY;

export interface ClassifyTabProps {
  readonly board: Board;
  /** Changes with every poll and teammate signal the panel receives. */
  readonly liveVersion: number;
  /** A decision returns the new board, which the panel shows. */
  readonly onBoardUpdated: (board: Board, notice: string) => void;
}

/** The Classify tab (DESIGN.md S3): assessments first, then the facts behind them. */
export default function ClassifyTab(props: ClassifyTabProps) {
  const live = useLiveView('v1.classify.get', {}, props.liveVersion);
  const platform = usePlatform();

  const open = (dialog: PanelDialog, view: ClassifyView, onResult: (payload: unknown) => void) => {
    void platform.openModal({
      context: { v: 1, dialog, board: props.board, classify: view },
      size: 'medium',
      onClose: onResult,
    });
  };
  const editFact = (view: ClassifyView, fact: KnownFactKey) => {
    open({ kind: 'fact', path: fact.path, entityId: fact.entityId }, view, (payload) => {
      const result = classifyModalResultSchema.safeParse(payload);
      if (result.success) live.replace(result.data.classify, result.data.notice);
    });
  };
  const decide = (view: ClassifyView, regimeId: string, outcome: string | null) => {
    open(
      {
        kind: 'decision',
        regimeId,
        factsHash: view.factsHash,
        ...(outcome !== null && { outcome }),
      },
      view,
      (payload) => {
        const result = panelModalResultSchema.safeParse(payload);
        if (!result.success) return;
        props.onBoardUpdated(result.data.board, result.data.notice);
        // The card shows the decision once the view is read again.
        void live.refresh();
      },
    );
  };

  return (
    <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
      {(initial) => {
        const view = live.view ?? initial;
        return (
          <Stack space="space.200">
            {live.notice !== null && <Notice text={live.notice} onDismiss={live.dismissNotice} />}
            {view.regimes.length === 0 ? (
              <EmptyState title={C.empty.title} description={C.empty.description} />
            ) : (
              <Stack space="space.150">
                {view.regimes.map((regime) => (
                  <RegimeCard
                    key={regime.regimeId}
                    regime={regime}
                    view={view}
                    onEnterFact={(fact) => {
                      editFact(view, fact);
                    }}
                    onDecide={(chosen, outcome) => {
                      decide(view, chosen.regimeId, outcome);
                    }}
                  />
                ))}
              </Stack>
            )}
            {view.facts.length > 0 && (
              <FactsSection
                view={view}
                onEdit={(fact) => {
                  editFact(view, fact);
                }}
              />
            )}
          </Stack>
        );
      }}
    </QueryBoundary>
  );
}
