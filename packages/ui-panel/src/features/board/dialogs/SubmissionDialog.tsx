import { CharacterCounter, ErrorMessage, Fieldset, HelperMessage, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import Textfield from '@atlaskit/textfield';
import type { Board, FiledDraft, SubmissionChannel } from '@clockwork/shared';
import { earliestSubmission, SUBMISSION_SKEW_MS } from '@clockwork/shared/clock';
import { formatDual, fromEpochMs, localDateOf, localTimeOf } from '@clockwork/shared/time';
import { useMutation, usePlatform, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { DRAFTS_COPY, PANEL_COPY } from '../../../copy';
import { titleOf } from '../format';
import { DueTimeFields, toUtc } from './DueTimeFields';

const S = PANEL_COPY.dialog.submission;
const CHANNELS = Object.keys(S.channels) as SubmissionChannel[];

/**
 * Records that a notice was sent (DESIGN.md S7). The time is the one the person
 * states, defaulting to now; it closes the obligation and starts the clocks
 * that wait on it, which the record lists before it is written.
 */
export default function SubmissionDialog(props: {
  readonly board: Board;
  readonly obligationKey: string;
  /** Opened from the Drafts tab: the saved version being filed (F5.2 E8). */
  readonly draft?: FiledDraft | undefined;
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}) {
  const { timezone: zone } = usePlatformContext();
  const platform = usePlatform();
  const [now] = useState(() => fromEpochMs(platform.now()));
  const [date, setDate] = useState(() => localDateOf(now, zone));
  const [time, setTime] = useState(() => localTimeOf(now, zone));
  const [channel, setChannel] = useState<SubmissionChannel | null>(null);
  const [reference, setReference] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.obligations.recordSubmission');
  const obligation = props.board.obligations.find(
    (candidate) => candidate.key === props.obligationKey,
  );
  if (!obligation) return null;
  const sentAt = toUtc(date, time, zone);
  // The server checks both bounds with its own clock (ADR-22); these say why early.
  const future = sentAt !== null && Date.parse(sentAt) > platform.now() + SUBMISSION_SKEW_MS;
  const beforeStart =
    sentAt !== null &&
    Date.parse(sentAt) < Date.parse(earliestSubmission(obligation, props.board.awareness.at));
  const describedBy = [
    'cw-submission-help',
    ...(future ? ['cw-submission-future'] : []),
    ...(beforeStart ? ['cw-submission-early'] : []),
  ].join(' ');
  const dependants = props.board.obligations.filter(
    (candidate) =>
      candidate.regime.id === obligation.regime.id &&
      candidate.entityId === obligation.entityId &&
      candidate.dependsOn === obligation.kind,
  );
  const trimmed = reference.trim();
  return (
    <ConfirmLegalAction
      title={S.title}
      confirmLabel={S.confirm}
      canConfirm={
        sentAt !== null && !future && !beforeStart && channel !== null && trimmed.length <= 200
      }
      onClose={props.onClose}
      onConfirm={async () => {
        if (sentAt === null || channel === null) return null;
        const envelope = await run({
          obligationKey: obligation.key,
          submittedAt: sentAt,
          channel,
          reference: trimmed === '' ? null : trimmed,
          ...(props.draft && { draft: props.draft }),
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, PANEL_COPY.done.submission);
        return null;
      }}
      record={[
        { label: S.obligation, value: titleOf(obligation) },
        ...(props.draft
          ? [{ label: S.filed, value: DRAFTS_COPY.file.filedVersion(props.draft.version) }]
          : []),
        { label: S.sentAt, value: sentAt === null ? '—' : formatDual(sentAt, zone) },
        { label: S.channel, value: channel === null ? '—' : S.channels[channel] },
        ...(trimmed === '' ? [] : [{ label: S.reference, value: trimmed }]),
        ...(dependants.length === 0
          ? []
          : [{ label: S.starts, value: dependants.map(titleOf).join(', ') }]),
        { label: PANEL_COPY.dialog.decision.recordedBy, value: PANEL_COPY.dialog.you },
        { label: PANEL_COPY.dialog.decision.recordedAt, value: PANEL_COPY.dialog.whenConfirmed },
      ]}
    >
      <Stack space="space.200">
        <Fieldset legend={S.channel}>
          <RadioGroup
            name="cw-submission-channel"
            value={channel}
            options={CHANNELS.map((value) => ({ label: S.channels[value], value }))}
            isRequired
            onChange={(event) => {
              setChannel(event.currentTarget.value as SubmissionChannel);
            }}
          />
        </Fieldset>
        <Stack space="space.050">
          <DueTimeFields
            idPrefix="cw-submission"
            zone={zone}
            date={date}
            time={time}
            onDate={setDate}
            onTime={setTime}
            describedBy={describedBy}
            invalid={future || beforeStart}
          />
          <HelperMessage>
            <span id="cw-submission-help">{S.sentHelp}</span>
          </HelperMessage>
          {future && (
            <ErrorMessage>
              <span id="cw-submission-future">{S.future}</span>
            </ErrorMessage>
          )}
          {beforeStart && (
            <ErrorMessage>
              <span id="cw-submission-early">{S.beforeStart}</span>
            </ErrorMessage>
          )}
        </Stack>
        <Stack space="space.050">
          <Label htmlFor="cw-submission-reference">{S.reference}</Label>
          <Textfield
            id="cw-submission-reference"
            value={reference}
            onChange={(event) => {
              setReference(event.currentTarget.value);
            }}
          />
          <CharacterCounter
            currentValue={reference}
            maxCharacters={200}
            inputId="cw-submission-reference"
          />
        </Stack>
      </Stack>
    </ConfirmLegalAction>
  );
}
