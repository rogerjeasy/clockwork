import { CharacterCounter, ErrorMessage, HelperMessage, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { titleOf } from '../format';
import { DueTimeFields, toUtc } from './DueTimeFields';

const E = PANEL_COPY.dialog.extend;

/** Records a granted extension, bound to the deadline the person saw (design §8). */
export default function ExtendDialog(props: {
  readonly board: Board;
  readonly obligationKey: string;
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}) {
  const { timezone: zone } = usePlatformContext();
  const obligation = props.board.obligations.find(
    (candidate) => candidate.key === props.obligationKey,
  );
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [grantedBy, setGrantedBy] = useState('');
  const [reason, setReason] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.clocks.extend');
  const current = obligation?.dueAt ?? null;
  if (!obligation || current === null) return null;
  const next = toUtc(date, time, zone);
  const later = next !== null && Date.parse(next) > Date.parse(current);
  return (
    <ConfirmLegalAction
      title={E.title}
      confirmLabel={E.confirm}
      canConfirm={
        later &&
        grantedBy.trim() !== '' &&
        grantedBy.length <= 200 &&
        reason.trim() !== '' &&
        reason.length <= 2000
      }
      onClose={props.onClose}
      onConfirm={async () => {
        if (next === null) return null;
        const envelope = await run({
          obligationKey: obligation.key,
          expectedDueAt: current,
          newDueAt: next,
          grantedBy,
          reason,
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, PANEL_COPY.done.extension);
        return null;
      }}
      record={[
        { label: E.obligation, value: titleOf(obligation) },
        { label: E.current, value: formatDual(current, zone) },
        { label: E.next, value: next === null ? '—' : formatDual(next, zone) },
        { label: E.grantedBy, value: grantedBy || '—' },
      ]}
    >
      <Stack space="space.200">
        <DueTimeFields
          idPrefix="cw-extend"
          zone={zone}
          date={date}
          time={time}
          onDate={setDate}
          onTime={setTime}
          {...(next !== null && !later && { describedBy: 'cw-extend-not-later', invalid: true })}
        />
        {next !== null && !later && (
          <ErrorMessage>
            <span id="cw-extend-not-later">{E.notLater}</span>
          </ErrorMessage>
        )}
        <Stack space="space.050">
          <Label htmlFor="cw-granted-by">{E.grantedBy}</Label>
          <Textfield
            id="cw-granted-by"
            value={grantedBy}
            onChange={(event) => {
              setGrantedBy(event.currentTarget.value);
            }}
          />
          <CharacterCounter currentValue={grantedBy} maxCharacters={200} inputId="cw-granted-by" />
          <HelperMessage>{E.grantedByHelp}</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label htmlFor="cw-extend-reason">{E.reason}</Label>
          <TextArea
            id="cw-extend-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.currentTarget.value);
            }}
          />
          <CharacterCounter currentValue={reason} maxCharacters={2000} inputId="cw-extend-reason" />
        </Stack>
      </Stack>
    </ConfirmLegalAction>
  );
}
