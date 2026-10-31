import { CharacterCounter, Label } from '@atlaskit/form';
import { Stack, Text } from '@atlaskit/primitives/compiled';
import TextArea from '@atlaskit/textarea';
import { ROLE_LABELS, type DraftsView, type Role } from '@clockwork/shared';
import { useMutation } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { DRAFTS_COPY, PANEL_COPY } from '../../copy';

const W = DRAFTS_COPY.withdraw;
const REASON_MAX = 1000;

/**
 * Takes back the viewer's own approval of the latest version, with the reason
 * (F6.2 R1). The approval stays in the record, marked as withdrawn, and the
 * notice needs approval again before it is filed.
 */
export default function DraftWithdrawDialog(props: {
  readonly view: DraftsView;
  readonly role: Role;
  readonly onClose: () => void;
  readonly onDone: (drafts: DraftsView, notice: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.drafts.withdrawApproval');
  const { selected } = props.view;
  const version = selected?.version;
  if (!selected || !version) return null;
  const title = props.view.obligations.find((o) => o.key === selected.obligationKey)?.title;
  const why = reason.trim();
  return (
    <ConfirmLegalAction
      title={W.title}
      confirmLabel={W.confirm}
      canConfirm={why.length > 0 && why.length <= REASON_MAX}
      onClose={props.onClose}
      onConfirm={async () => {
        const envelope = await run({
          obligationKey: selected.obligationKey,
          version: version.number,
          role: props.role,
          reason: why,
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, W.done(version.number));
        return null;
      }}
      record={[
        ...(title ? [{ label: W.notice, value: title }] : []),
        { label: W.version, value: DRAFTS_COPY.notice.version(version.number) },
        { label: W.role, value: ROLE_LABELS[props.role] },
        { label: W.reasonRecord, value: why === '' ? '—' : why },
        { label: W.by, value: PANEL_COPY.dialog.you },
        { label: W.at, value: PANEL_COPY.dialog.whenConfirmed },
      ]}
    >
      <Stack space="space.150">
        <Text as="p">{W.help}</Text>
        <Stack space="space.050">
          <Label htmlFor="cw-withdraw-reason">{W.reason}</Label>
          <TextArea
            id="cw-withdraw-reason"
            isRequired
            value={reason}
            onChange={(event) => {
              setReason(event.currentTarget.value);
            }}
          />
          <CharacterCounter
            currentValue={reason}
            maxCharacters={REASON_MAX}
            inputId="cw-withdraw-reason"
          />
        </Stack>
      </Stack>
    </ConfirmLegalAction>
  );
}
