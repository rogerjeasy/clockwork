import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { panelModalContextSchema, type Board } from '@clockwork/shared';
import { COPY, usePlatform } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../../copy';
import AddObligationDialog from './AddObligationDialog';
import ExtendDialog from './ExtendDialog';
import PauseDialog from './PauseDialog';
import RecordDecisionDialog from './RecordDecisionDialog';
import SubmissionDialog from './SubmissionDialog';

const styles = cssMap({
  page: { paddingBlock: token('space.300'), paddingInline: token('space.300') },
});

/**
 * The panel's resource, loaded by Forge into a modal: renders the one dialog
 * the panel asked for. Success closes the modal with the new board, which the
 * panel shows; cancel closes it with nothing.
 */
export default function DialogSurface({ modal }: { readonly modal: unknown }) {
  const platform = usePlatform();
  const close = () => {
    void platform.closeModal();
  };
  const done = (board: Board, notice: string) => {
    void platform.closeModal({ board, notice });
  };
  const context = panelModalContextSchema.safeParse(modal);
  if (!context.success) {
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
  const { dialog, board } = context.data;
  switch (dialog.kind) {
    case 'decision':
      return (
        <RecordDecisionDialog
          board={board}
          regimeId={dialog.regimeId}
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
          onClose={close}
          onDone={done}
        />
      );
    case 'manual':
      return <AddObligationDialog onClose={close} onDone={done} />;
  }
}
