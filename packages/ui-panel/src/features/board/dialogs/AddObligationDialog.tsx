import { CharacterCounter, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import Textfield from '@atlaskit/textfield';
import type { Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalActionModal } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { DueTimeFields, toUtc } from './DueTimeFields';

const M = PANEL_COPY.dialog.manual;

/** Adds an obligation the rule library does not cover, such as a contract clause. */
export default function AddObligationDialog(props: {
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}) {
  const { timezone: zone } = usePlatformContext();
  const [label, setLabel] = useState('');
  const [counterpart, setCounterpart] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.obligations.addManual');
  const dueAt = toUtc(date, time, zone);
  return (
    <ConfirmLegalActionModal
      title={M.title}
      confirmLabel={M.confirm}
      canConfirm={
        label.trim() !== '' &&
        label.length <= 200 &&
        counterpart.trim() !== '' &&
        counterpart.length <= 200 &&
        dueAt !== null
      }
      onClose={props.onClose}
      onConfirm={async () => {
        if (dueAt === null) return null;
        const envelope = await run({
          label,
          counterpart,
          dueAt,
          ownerAccountId: null,
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, PANEL_COPY.done.manual);
        return null;
      }}
      record={[
        { label: M.label, value: label || '—' },
        { label: M.counterpart, value: counterpart || '—' },
        { label: M.due, value: dueAt === null ? '—' : formatDual(dueAt, zone) },
      ]}
    >
      <Stack space="space.200">
        <Stack space="space.050">
          <Label htmlFor="cw-manual-label">{M.label}</Label>
          <Textfield
            id="cw-manual-label"
            value={label}
            onChange={(event) => {
              setLabel(event.currentTarget.value);
            }}
          />
          <CharacterCounter currentValue={label} maxCharacters={200} inputId="cw-manual-label" />
        </Stack>
        <Stack space="space.050">
          <Label htmlFor="cw-manual-counterpart">{M.counterpart}</Label>
          <Textfield
            id="cw-manual-counterpart"
            value={counterpart}
            onChange={(event) => {
              setCounterpart(event.currentTarget.value);
            }}
          />
          <CharacterCounter
            currentValue={counterpart}
            maxCharacters={200}
            inputId="cw-manual-counterpart"
          />
        </Stack>
        <DueTimeFields
          idPrefix="cw-manual"
          zone={zone}
          date={date}
          time={time}
          onDate={setDate}
          onTime={setTime}
        />
      </Stack>
    </ConfirmLegalActionModal>
  );
}
