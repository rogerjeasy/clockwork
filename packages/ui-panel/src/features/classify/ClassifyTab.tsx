import { Stack } from '@atlaskit/primitives/compiled';
import {
  classifyModalResultSchema,
  panelModalResultSchema,
  type Board,
  type ClassifyView,
  type FactProposalView,
  type PanelDialog,
} from '@clockwork/shared';
import {
  EmptyState,
  LoadingSkeleton,
  QueryBoundary,
  useClient,
  useLiveView,
  usePlatform,
} from '@clockwork/ui-shared';
import { CLASSIFY_COPY } from '../../copy';
import { Notice } from '../board/Notice';
import { FactsSection, type ProposalActions } from './FactsSection';
import { definitionOf, type KnownFact, type KnownFactKey } from './format';
import { RecurringSection } from './RecurringSection';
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
  const client = useClient();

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
        // The panel reads the open tab again with the new board, so the card
        // shows the decision.
        props.onBoardUpdated(result.data.board, result.data.notice);
      },
    );
  };

  /** Accept records the proposed value in the caller's name; Dismiss turns it down (ADR-49). */
  const proposalActions = (view: ClassifyView): ProposalActions => ({
    onAccept: async (fact: KnownFact, proposal: FactProposalView) => {
      const envelope = await client.invoke('v1.facts.record', {
        path: fact.path,
        entityId: fact.entityId,
        entry: { kind: 'value', value: proposal.value },
        note: null,
        proposalId: proposal.id,
        idempotencyKey: crypto.randomUUID(),
      });
      if (envelope.ok) {
        live.replace(envelope.data, C.proposal.accepted(definitionOf(fact.path).label));
      } else {
        live.replace(view, envelope.error.message);
      }
    },
    onDismiss: async (proposal: FactProposalView) => {
      const envelope = await client.invoke('v1.facts.dismissProposal', {
        proposalId: proposal.id,
        idempotencyKey: crypto.randomUUID(),
      });
      live.replace(
        envelope.ok ? envelope.data : view,
        envelope.ok ? C.proposal.dismissed : envelope.error.message,
      );
    },
  });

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
            {/* Asked only where a regime counts recurring incidents (ADR-54): no search elsewhere. */}
            {view.facts.some((fact) => fact.path === 'incident.apparentRootCause') && (
              <RecurringSection
                view={view}
                onEnterRootCause={() => {
                  editFact(view, { path: 'incident.apparentRootCause', entityId: null });
                }}
              />
            )}
            {view.facts.length > 0 && (
              <FactsSection
                view={view}
                onEdit={(fact) => {
                  editFact(view, fact);
                }}
                proposals={proposalActions(view)}
              />
            )}
          </Stack>
        );
      }}
    </QueryBoundary>
  );
}
