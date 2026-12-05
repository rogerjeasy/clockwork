import { CharacterCounter, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import TextArea from '@atlaskit/textarea';
import type { Board } from '@clockwork/shared';
import { EVIDENCE_COPY } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useMutation } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { titleOf } from '../format';
import {
  companionsOf,
  oralLimitOf,
  StatementFields,
  TogetherField,
  useStatement,
  type PauseMode,
} from './LawEnforcementFields';

const P = PANEL_COPY.dialog.pause;

/**
 * Pauses a pausable clock, or resumes a paused one; both are legal actions. A
 * law-enforcement delay (164.412, ADR-41) also asks for its statement and can
 * take the breach's other notices with it.
 */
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
  const mode: PauseMode = props.resume
    ? 'resume'
    : obligation?.adjustments.activePause?.statement === 'oral'
      ? 'replace'
      : 'pause';
  const [reason, setReason] = useState('');
  const [together, setTogether] = useState(true);
  const statement = useStatement(mode === 'replace' ? 'written' : null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const pause = useMutation('v1.clocks.pause');
  const resume = useMutation('v1.clocks.resume');
  const dueAt = obligation?.dueAt ?? null;
  if (!obligation || dueAt === null) return null;
  const oralLimit = oralLimitOf(obligation);
  const others = companionsOf(props.board, obligation, mode);
  const withOthers = others.length > 0 ? { together } : {};
  const reasonGiven = reason.trim() !== '' && reason.length <= 2000;
  return (
    <ConfirmLegalAction
      title={mode === 'replace' ? P.writtenTitle : props.resume ? P.resumeTitle : P.title}
      confirmLabel={
        mode === 'replace' ? P.writtenConfirm : props.resume ? P.resumeConfirm : P.confirm
      }
      canConfirm={props.resume || (reasonGiven && (oralLimit === null || statement.ready))}
      onClose={props.onClose}
      onConfirm={async () => {
        const envelope = props.resume
          ? await resume.run({ obligationKey: obligation.key, ...withOthers, idempotencyKey })
          : await pause.run({
              obligationKey: obligation.key,
              expectedDueAt: dueAt,
              reason,
              ...(oralLimit !== null && statement.statement && { statement: statement.statement }),
              ...(statement.until !== null && { until: statement.until }),
              ...withOthers,
              idempotencyKey,
            });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, props.resume ? PANEL_COPY.done.resume : PANEL_COPY.done.pause);
        return null;
      }}
      record={[
        { label: P.obligation, value: titleOf(obligation) },
        ...(props.resume ? [] : [{ label: P.reason, value: reason || '—' }]),
        ...(statement.statement && oralLimit !== null && !props.resume
          ? [{ label: P.statement, value: EVIDENCE_COPY.statement[statement.statement] }]
          : []),
        ...(statement.until === null
          ? []
          : [{ label: P.until, value: formatDual(statement.until, statement.zone) }]),
        ...(others.length > 0 && together
          ? [{ label: P.also, value: others.map((other) => titleOf(other)).join(', ') }]
          : []),
      ]}
    >
      <Stack space="space.200">
        {!props.resume && oralLimit !== null && (
          <StatementFields value={statement} oralLimitDays={oralLimit} choose={mode === 'pause'} />
        )}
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
            <CharacterCounter
              currentValue={reason}
              maxCharacters={2000}
              inputId="cw-pause-reason"
            />
          </Stack>
        )}
        {others.length > 0 && (
          <TogetherField
            others={others}
            resume={props.resume}
            checked={together}
            onChange={setTogether}
          />
        )}
      </Stack>
    </ConfirmLegalAction>
  );
}
