import { CharacterCounter, ErrorMessage, Fieldset, HelperMessage, Label } from '@atlaskit/form';
import { cssMap, cx } from '@atlaskit/css';
import Link from '@atlaskit/link';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import SectionMessage from '@atlaskit/section-message';
import TextArea from '@atlaskit/textarea';
import { token } from '@atlaskit/tokens';
import type { AwarenessSignal, AwarenessView, Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { AWARENESS_COPY, gapText } from '../../../copy';
import { sourcesByCause } from '../awarenessSources';
import { DueTimeFields, toUtc } from './DueTimeFields';

const D = AWARENESS_COPY.dialog;

const styles = cssMap({
  item: {
    paddingBlock: token('space.075'),
    paddingInlineStart: token('space.150'),
    borderInlineStartWidth: token('border.width.selected'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border'),
    minWidth: '0',
    overflowWrap: 'anywhere',
  },
  strong: { borderInlineStartColor: token('color.border.warning') },
  quote: { fontStyle: 'italic', overflowWrap: 'anywhere' },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  list: { listStyle: 'none', paddingInlineStart: '0', marginBlock: '0' },
});

type Choice = 'earliest' | 'other' | 'kept';

function SignalItem({ signal, zone }: { readonly signal: AwarenessSignal; readonly zone: string }) {
  const credible = signal.strength === 'person' || signal.strength === 'system';
  return (
    <Box as="li" xcss={cx(styles.item, credible && styles.strong)}>
      <Stack space="space.025">
        <Text as="p" size="small" color="color.text.subtle">
          {formatDual(signal.at, zone)} · {AWARENESS_COPY.kind[signal.kind]} ·{' '}
          {D.strength[signal.strength]}
        </Text>
        <Box xcss={styles.text}>
          <Text as="p">
            {signal.summary}
            {signal.who ? ` ${D.by(signal.who)}` : ''}
          </Text>
        </Box>
        {signal.quote && (
          <Box xcss={styles.quote}>
            <Text as="p" size="small">
              “{signal.quote}”
            </Text>
          </Box>
        )}
        {signal.link && /^https?:\/\//i.test(signal.link) && (
          <Box>
            <Link href={signal.link} target="_blank">
              {D.open}
            </Link>
          </Box>
        )}
      </Stack>
    </Box>
  );
}

/** Records awareness against the signs the person saw (F13, ADR-44). */
export default function AwarenessDialog(props: {
  readonly board: Board;
  readonly view: AwarenessView;
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}) {
  const { view } = props;
  const { timezone: zone } = usePlatformContext();
  const earliest = view.earliest;
  const [choice, setChoice] = useState<Choice>(earliest ? 'earliest' : 'kept');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const record = useMutation('v1.awareness.record');
  const reload = useMutation('v1.clocks.getBoard');

  const other = toUtc(date, time, zone);
  const chosenAt =
    choice === 'kept' ? view.awarenessAt : choice === 'earliest' ? (earliest?.at ?? null) : other;
  const ms = chosenAt === null ? null : Date.parse(chosenAt);
  const inRange =
    ms !== null &&
    ms >= Date.parse(view.earliestAllowed) &&
    ms <= Date.parse(view.latestAllowed) + 2 * 60_000;
  const later = ms !== null && ms > Date.parse(view.createdAt);
  const blockedLater = choice !== 'kept' && later && !view.canMoveLater;
  const unchanged = choice !== 'kept' && chosenAt === view.awarenessAt;
  const before = view.signals.filter(
    (signal) => Date.parse(signal.at) < Date.parse(view.awarenessAt),
  );
  const cited =
    choice === 'kept' || chosenAt === null
      ? []
      : view.signals
          .filter(
            (signal) =>
              (signal.strength === 'person' || signal.strength === 'system') &&
              Date.parse(signal.at) <= Date.parse(chosenAt),
          )
          .slice(0, 50);
  const unread = sourcesByCause(view.sources);
  const reasonOk = reason.trim().length >= 10 && reason.length <= 1000;

  const options = [
    ...(earliest
      ? [{ label: D.earliestChoice(formatDual(earliest.at, zone)), value: 'earliest' }]
      : []),
    { label: D.otherChoice, value: 'other' },
    { label: D.keep(formatDual(view.awarenessAt, zone)), value: 'kept' },
  ];

  return (
    <ConfirmLegalAction
      title={D.title}
      confirmLabel={D.confirm}
      canConfirm={
        view.canRecord && chosenAt !== null && inRange && !blockedLater && !unchanged && reasonOk
      }
      onClose={props.onClose}
      onConfirm={async () => {
        if (chosenAt === null) return null;
        const envelope = await record.run({
          outcome: choice === 'kept' ? 'kept' : 'corrected',
          ...(choice === 'kept' ? {} : { at: chosenAt }),
          signalIds: cited.map((signal) => signal.id),
          signalsHash: view.signalsHash,
          reason,
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        const board = await reload.run({});
        if (!board.ok) return board.error;
        props.onDone(board.data, choice === 'kept' ? D.done.kept : D.done.corrected);
        return null;
      }}
      record={[
        { label: D.record.current, value: formatDual(view.awarenessAt, zone) },
        { label: D.record.outcome, value: choice === 'kept' ? D.record.kept : D.record.corrected },
        { label: D.record.next, value: chosenAt === null ? '—' : formatDual(chosenAt, zone) },
        { label: D.record.cited, value: String(cited.length) },
      ]}
    >
      <Stack space="space.200">
        <Text as="p">{D.intro}</Text>
        {!view.canRecord && (
          <SectionMessage appearance="information">
            <Text as="p">
              {view.statement || view.basis !== 'created' ? D.decided : D.readOnly}
            </Text>
          </SectionMessage>
        )}
        <Stack space="space.100">
          <Text as="p" weight="bold">
            {D.signals}
          </Text>
          {before.length === 0 && <Text as="p">{D.noSignals}</Text>}
          <Stack as="ul" space="space.100" xcss={styles.list}>
            {view.signals.map((signal) => (
              <SignalItem key={signal.id} signal={signal} zone={zone} />
            ))}
          </Stack>
          {(
            [
              [D.notOnSite, unread.notOnSite],
              [D.failed, unread.failed],
            ] as const
          ).map(([label, sources]) =>
            sources.length > 0 ? (
              <Text key={label} as="p" size="small" color="color.text.subtle">
                {label}:{' '}
                {sources
                  .map(
                    (source) =>
                      `${AWARENESS_COPY.source[source.source]}${source.reason ? ` (${source.reason})` : ''}`,
                  )
                  .join('; ')}
              </Text>
            ) : null,
          )}
        </Stack>
        {earliest && view.gapMinutes !== null && (
          <Stack space="space.100">
            <Text as="p" weight="bold">
              {D.effectsTitle} ({gapText(view.gapMinutes)})
            </Text>
            {view.effects.length === 0 ? (
              <Text as="p">{D.effectsNone}</Text>
            ) : (
              <Stack as="ul" space="space.075" xcss={styles.list}>
                {view.effects.map((effect) => (
                  <Box as="li" key={effect.obligationKey} xcss={styles.text}>
                    <Text as="p" size="small">
                      <Text weight="bold">{effect.title}</Text>:{' '}
                      {D.dueChange(
                        effect.dueBefore ? formatDual(effect.dueBefore, zone) : '—',
                        effect.dueAfter ? formatDual(effect.dueAfter, zone) : '—',
                      )}
                    </Text>
                  </Box>
                ))}
              </Stack>
            )}
          </Stack>
        )}
        {view.canRecord && (
          <>
            <Fieldset legend={D.choice}>
              <RadioGroup
                name="cw-awareness-choice"
                value={choice}
                options={options}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setChoice(value === 'earliest' || value === 'other' ? value : 'kept');
                }}
              />
              <HelperMessage>{choice === 'kept' ? D.keepHelp : D.otherHelp}</HelperMessage>
            </Fieldset>
            {choice === 'other' && (
              <Stack space="space.050">
                <DueTimeFields
                  idPrefix="cw-awareness"
                  zone={zone}
                  date={date}
                  time={time}
                  onDate={setDate}
                  onTime={setTime}
                  {...(other !== null &&
                    !inRange && { describedBy: 'cw-awareness-range', invalid: true })}
                />
                <Inline>
                  <HelperMessage>
                    {D.range(
                      formatDual(view.earliestAllowed, zone),
                      formatDual(view.latestAllowed, zone),
                    )}
                  </HelperMessage>
                </Inline>
                {other !== null && !inRange && (
                  <ErrorMessage>
                    <span id="cw-awareness-range">{D.outOfRange}</span>
                  </ErrorMessage>
                )}
              </Stack>
            )}
            {blockedLater && <ErrorMessage>{D.laterNeedsOwner}</ErrorMessage>}
            <Stack space="space.050">
              <Label htmlFor="cw-awareness-reason">{D.reason}</Label>
              <TextArea
                id="cw-awareness-reason"
                value={reason}
                onChange={(event) => {
                  setReason(event.currentTarget.value);
                }}
              />
              <CharacterCounter
                currentValue={reason}
                maxCharacters={1000}
                minCharacters={10}
                inputId="cw-awareness-reason"
              />
              <HelperMessage>{D.reasonHelp}</HelperMessage>
            </Stack>
          </>
        )}
      </Stack>
    </ConfirmLegalAction>
  );
}
