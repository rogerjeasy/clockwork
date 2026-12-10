import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import {
  panelModalContextSchema,
  type Board,
  type ClassifyView,
  type DraftsView,
  type ImpactView,
} from '@clockwork/shared';
import { COPY, DrillTime, usePlatform } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../../copy';
import FactDialog from '../../classify/FactDialog';
import DraftApproveDialog from '../../drafts/DraftApproveDialog';
import DraftCompareDialog from '../../drafts/DraftCompareDialog';
import DraftFieldDialog from '../../drafts/DraftFieldDialog';
import DraftWithdrawDialog from '../../drafts/DraftWithdrawDialog';
import ServicesDialog from '../../impact/ServicesDialog';
import AddObligationDialog from './AddObligationDialog';
import AwarenessDialog from './AwarenessDialog';
import ExtendDialog from './ExtendDialog';
import PauseDialog from './PauseDialog';
import RecordDecisionDialog from './RecordDecisionDialog';
import SubmissionDialog from './SubmissionDialog';

const styles = cssMap({
  page: { paddingBlock: token('space.300'), paddingInline: token('space.300') },
});

/**
 * The panel's resource, loaded by Forge into a modal: renders the one dialog
 * the panel asked for. Success closes the modal with the new board (or, for
 * the affected services, the new impact), which the panel shows; cancel
 * closes it with nothing.
 */
export default function DialogSurface({ modal }: { readonly modal: unknown }) {
  const platform = usePlatform();
  const close = () => {
    void platform.closeModal();
  };
  const done = (board: Board, notice: string) => {
    void platform.closeModal({ board, notice });
  };
  const doneImpact = (impact: ImpactView, notice: string) => {
    void platform.closeModal({ impact, notice });
  };
  const doneClassify = (classify: ClassifyView, notice: string) => {
    void platform.closeModal({ classify, notice });
  };
  const doneDrafts = (drafts: DraftsView, notice: string) => {
    void platform.closeModal({ drafts, notice });
  };
  const context = panelModalContextSchema.safeParse(modal);
  // The services dialog needs the impact the person saw; without it, it cannot open.
  const unreadable =
    !context.success ||
    (context.data.dialog.kind === 'services' && !context.data.impact) ||
    (context.data.dialog.kind === 'fact' && !context.data.classify) ||
    (context.data.dialog.kind === 'awareness' && !context.data.awareness) ||
    ((context.data.dialog.kind === 'draftField' ||
      context.data.dialog.kind === 'draftCompare' ||
      context.data.dialog.kind === 'draftApprove' ||
      context.data.dialog.kind === 'draftWithdraw') &&
      context.data.drafts?.selected?.obligationKey !== context.data.dialog.obligationKey);
  if (!context.success || unreadable) {
    return (
      <Box xcss={styles.page}>
        <Stack space="space.200">
          <Text as="p">{PANEL_COPY.modal.unreadable}</Text>
          <Box>
            <Button onClick={close}>{COPY.legal.cancel}</Button>
          </Box>
        </Stack>
      </Box>
    );
  }
  const { dialog, board, impact, classify, drafts, awareness } = context.data;
  // A drill's dialogs read its virtual clock, as its board does (ADR-39).
  return (
    <DrillTime drill={board.drill} generatedAt={board.generatedAt}>
      {chosen()}
    </DrillTime>
  );

  function chosen() {
    switch (dialog.kind) {
      case 'decision':
        return (
          <RecordDecisionDialog
            board={board}
            regimeId={dialog.regimeId}
            outcome={dialog.outcome}
            factsHash={dialog.factsHash}
            classify={classify}
            onClose={close}
            onDone={done}
          />
        );
      case 'extend':
        return (
          <ExtendDialog
            board={board}
            obligationKey={dialog.obligationKey}
            onClose={close}
            onDone={done}
          />
        );
      case 'pause':
      case 'resume':
        return (
          <PauseDialog
            board={board}
            obligationKey={dialog.obligationKey}
            resume={dialog.kind === 'resume'}
            onClose={close}
            onDone={done}
          />
        );
      case 'submit':
        return (
          <SubmissionDialog
            board={board}
            obligationKey={dialog.obligationKey}
            draft={dialog.draft}
            unapproved={dialog.unapproved}
            approvedDraft={dialog.approvedDraft}
            onClose={close}
            onDone={done}
          />
        );
      case 'manual':
        return <AddObligationDialog prefill={dialog.prefill} onClose={close} onDone={done} />;
      case 'services':
        return impact && <ServicesDialog view={impact} onClose={close} onDone={doneImpact} />;
      case 'fact':
        return (
          classify && (
            <FactDialog
              view={classify}
              path={dialog.path}
              entityId={dialog.entityId}
              onClose={close}
              onDone={doneClassify}
            />
          )
        );
      case 'draftField':
        return (
          drafts && (
            <DraftFieldDialog
              view={drafts}
              fieldId={dialog.fieldId}
              onClose={close}
              onDone={doneDrafts}
            />
          )
        );
      case 'draftCompare':
        return drafts && <DraftCompareDialog view={drafts} onClose={close} />;
      case 'draftApprove':
        return (
          drafts && (
            <DraftApproveDialog
              view={drafts}
              onClose={close}
              onDone={doneDrafts}
              waiveFourEyes={dialog.waiveFourEyes === true}
            />
          )
        );
      case 'awareness':
        return (
          awareness && (
            <AwarenessDialog board={board} view={awareness} onClose={close} onDone={done} />
          )
        );
      case 'draftWithdraw':
        return (
          drafts && (
            <DraftWithdrawDialog
              view={drafts}
              role={dialog.role}
              onClose={close}
              onDone={doneDrafts}
            />
          )
        );
    }
  }
}
