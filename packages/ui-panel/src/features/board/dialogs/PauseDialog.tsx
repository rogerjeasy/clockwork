import { CharacterCounter, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import TextArea from '@atlaskit/textarea';
import type { Board } from '@clockwork/shared';
import { useMutation } from '@clockwork/ui-shared';
import { ConfirmLegalActionModal } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { titleOf } from '../format';

const P = PANEL_COPY.dialog.pause;

/** Pauses a pausable clock, or resumes a paused one. Both are legal actions. */
export default function PauseDialog(props: {
  readonly board: Board;
  readonly obligationKey: string;
  readonly resume: boolean;
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}) {
  const obligation = props.board.obligations.find(
    (candidate) => candidate.key === props.obligationKey,
  );
  const [reason, setReason] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const pause = useMutation('v1.clocks.pause');
  const resume = useMutation('v1.clocks.resume');
  const dueAt = obligation?.dueAt ?? null;
  if (!obligation || dueAt === null) return null;
  return (
    <ConfirmLegalActionModal
      title={props.resume ? P.resumeTitle : P.title}
      confirmLabel={props.resume ? P.resumeConfirm : P.confirm}
      canConfirm={props.resume || (reason.trim() !== '' && reason.length <= 2000)}
      onClose={props.onClose}
      onConfirm={async () => {
        const envelope = props.resume
          ? await resume.run({ obligationKey: obligation.key, idempotencyKey })
          : await pause.run({
              obligationKey: obligation.key,
              expectedDueAt: dueAt,
              reason,
              idempotencyKey,
            });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, props.resume ? PANEL_COPY.done.resume : PANEL_COPY.done.pause);
        return null;
      }}
      record={[
        { label: P.obligation, value: titleOf(obligation) },
        ...(props.resume ? [] : [{ label: P.reason, value: reason || '—' }]),
      ]}
    >
      {!props.resume && (
        <Stack space="space.050">
          <Label htmlFor="cw-pause-reason">{P.reason}</Label>
          <TextArea
            id="cw-pause-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.currentTarget.value);
            }}
          />
          <CharacterCounter currentValue={reason} maxCharacters={2000} inputId="cw-pause-reason" />
        </Stack>
      )}
    </ConfirmLegalActionModal>
  );
}
