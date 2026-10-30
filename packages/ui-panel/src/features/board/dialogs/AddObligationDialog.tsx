import { CharacterCounter, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import Textfield from '@atlaskit/textfield';
import type { Board, PanelDialog } from '@clockwork/shared';
import { formatDual, localDateOf, localTimeOf } from '@clockwork/shared/time';
import { useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { DueTimeFields, toUtc } from './DueTimeFields';

const M = PANEL_COPY.dialog.manual;

type PanelDialogPrefill = Extract<PanelDialog, { kind: 'manual' }>['prefill'];

/**
 * Adds an obligation the rule library does not cover. From the Impact tab it
 * opens pre-filled from a contract clause, which the obligation then tracks
 * (design D8, D16); every field stays editable.
 */
export default function AddObligationDialog(props: {
  readonly prefill?: PanelDialogPrefill | undefined;
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}) {
  const { timezone: zone } = usePlatformContext();
  const { prefill } = props;
  const [label, setLabel] = useState(prefill?.label ?? '');
  const [counterpart, setCounterpart] = useState(prefill?.counterpart ?? '');
  const [date, setDate] = useState(prefill ? localDateOf(prefill.dueAt, zone) : '');
  const [time, setTime] = useState(prefill ? localTimeOf(prefill.dueAt, zone) : '');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.obligations.addManual');
  const dueAt = toUtc(date, time, zone);
  return (
    <ConfirmLegalAction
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
          ...(prefill && { contractId: prefill.contractId }),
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
    </ConfirmLegalAction>
  );
}
