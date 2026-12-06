import { Checkbox } from '@atlaskit/checkbox';
import { CharacterCounter, Fieldset, HelperMessage, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import type { Board, ClassifyView } from '@clockwork/shared';
import { SUBMISSION_SKEW_MS } from '@clockwork/shared/clock';
import { formatDual } from '@clockwork/shared/time';
import { useMutation, usePlatform, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { DecisionPreview } from '../../classify/DecisionPreview';
import { toUtc } from './DueTimeFields';
import { EventTimeFields } from './EventTimeFields';
import { titleOf } from '../format';
import { startedClocks } from '../model';

const D = PANEL_COPY.dialog.decision;

/** "3 clocks started. First: …": the moment a decision makes deadlines firm (gap P1-1). */
export function decisionNotice(before: Board, after: Board, now: number, zone: string): string {
  const started = startedClocks(before, after, now);
  const first = started[0];
  const dueAt = first?.obligation.dueAt ?? null;
  if (first === undefined || dueAt === null) return PANEL_COPY.done.decision;
  return PANEL_COPY.done.clocksStarted(
    started.length,
    titleOf(first.obligation),
    formatDual(dueAt, zone),
  );
}

export interface RecordDecisionDialogProps {
  readonly board: Board;
  /** The regime to decide, when opened from one of its rows. */
  readonly regimeId: string | undefined;
  /** The outcome the checklist suggests, pre-selected (F2). */
  readonly outcome?: string | undefined;
  /** The facts hash the person saw on the Classify tab, which the decision binds to (F2 D10). */
  readonly factsHash?: string | undefined;
  /** The Classify view, for the assessment and the clocks each outcome starts. */
  readonly classify?: ClassifyView | undefined;
  readonly onClose: () => void;
  readonly onDone: (board: Board, notice: string) => void;
}

/**
 * What a stated event time means (ADR-42): before the incident was logged, the
 * deadline is earlier than the incident suggests; after a time already stated,
 * the clocks stay where they are, because a later statement never moves them.
 */
function eventNotices(
  board: Board,
  earliest: string | undefined,
  occurredAt: string,
  zone: string,
): string[] {
  const at = Date.parse(occurredAt);
  return [
    ...(at < Date.parse(board.awareness.at) ? [D.eventBeforeLogged] : []),
    ...(earliest !== undefined && at > Date.parse(earliest)
      ? [D.eventLater(formatDual(earliest, zone))]
      : []),
  ];
}

/** The earliest time already stated for the regime and the ticked entities, which their clocks run from. */
function earliestStated(
  board: Board,
  regimeId: string,
  entityIds: readonly string[],
): string | undefined {
  return board.obligations
    .flatMap((obligation) =>
      obligation.regime.id === regimeId &&
      obligation.entityId !== null &&
      entityIds.includes(obligation.entityId) &&
      obligation.decision?.occurredAt !== undefined
        ? [obligation.decision.occurredAt]
        : [],
    )
    .toSorted((a, b) => Date.parse(a) - Date.parse(b))[0];
}

/** Records a classification, materiality or data-risk decision: the legal anchor of most clocks. */
export default function RecordDecisionDialog(props: RecordDecisionDialogProps) {
  const { board } = props;
  // Every regime this person may decide, pending ones first: reclassification
  // of a decided regime is as legitimate as a first decision.
  const pendingIds = new Set(board.decisionsNeeded.map((target) => target.regimeId));
  const pending = board.decidable
    .filter((target) => board.access.decisionKinds.includes(target.decisionKind))
    .toSorted((a, b) => Number(pendingIds.has(b.regimeId)) - Number(pendingIds.has(a.regimeId)));
  const [regimeId, setRegimeId] = useState(props.regimeId ?? pending[0]?.regimeId ?? '');
  const regime = pending.find((candidate) => candidate.regimeId === regimeId);
  const [outcome, setOutcome] = useState(props.outcome ?? '');
  const [entityIds, setEntityIds] = useState<readonly string[]>(regime?.entityIds ?? []);
  const [rationale, setRationale] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventClock, setEventClock] = useState('');
  const { timezone: zone } = usePlatformContext();
  const platform = usePlatform();
  // One key for this dialog: a retry after a network failure is the same request.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.decisions.record');

  const entityName = (id: string) => board.entities.find((entity) => entity.id === id)?.name ?? id;
  const chosen = regime?.outcomes.find((candidate) => candidate.id === outcome);
  // A notifiable outcome of a regime that counts from a stated event asks when it happened (ADR-42).
  const question = chosen?.notifiable === true ? regime?.eventTime : undefined;
  const occurredAt = question ? toUtc(eventDate, eventClock, zone) : null;
  // The server refuses a future time with its own clock; this says why early.
  const future =
    occurredAt !== null && Date.parse(occurredAt) > platform.now() + SUBMISSION_SKEW_MS;
  const eventOk = !question || (occurredAt !== null && !future);
  const earliest = question ? earliestStated(board, regimeId, entityIds) : undefined;
  const notices = occurredAt === null ? [] : eventNotices(board, earliest, occurredAt, zone);
  // The clocks would run from the earliest time stated, this one included.
  const statedAt =
    occurredAt === null || future
      ? null
      : earliest !== undefined && Date.parse(earliest) < Date.parse(occurredAt)
        ? earliest
        : occurredAt;
  const actingRole = board.access.roles
    .filter((role) => role === 'compliance' || role === 'legal' || role === 'dpo')
    .map((role) => PANEL_COPY.roles[role])[0];

  function chooseRegime(id: string) {
    setRegimeId(id);
    setOutcome('');
    setEventDate('');
    setEventClock('');
    setEntityIds(pending.find((candidate) => candidate.regimeId === id)?.entityIds ?? []);
  }

  return (
    <ConfirmLegalAction
      title={D.title}
      confirmLabel={D.confirm}
      canConfirm={
        regime !== undefined &&
        chosen !== undefined &&
        entityIds.length > 0 &&
        rationale.trim() !== '' &&
        rationale.length <= 2000 &&
        eventOk
      }
      onClose={props.onClose}
      onConfirm={async () => {
        const envelope = await run({
          regimeId,
          outcome,
          entityIds: [...entityIds],
          rationale,
          ...(question && occurredAt !== null && { occurredAt }),
          ...(props.factsHash !== undefined && { factsHash: props.factsHash }),
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(
          envelope.data,
          decisionNotice(props.board, envelope.data, platform.now(), zone),
        );
        return null;
      }}
      record={[
        { label: D.regime, value: regime?.regimeName ?? '—' },
        { label: D.outcome, value: chosen?.label ?? '—' },
        { label: D.entities, value: entityIds.map(entityName).join(', ') || '—' },
        ...(question
          ? [
              {
                label: D.eventTime,
                value: occurredAt === null ? '—' : formatDual(occurredAt, zone),
              },
            ]
          : []),
        {
          label: D.recordedBy,
          value: actingRole ? D.actingAs(actingRole) : PANEL_COPY.dialog.you,
        },
        { label: D.recordedAt, value: PANEL_COPY.dialog.whenConfirmed },
      ]}
    >
      <Stack space="space.200">
        {pending.length > 1 && (
          <Fieldset legend={D.regime}>
            <RadioGroup
              name="cw-regime"
              value={regimeId}
              options={pending.map((candidate) => ({
                label: candidate.regimeName,
                value: candidate.regimeId,
              }))}
              onChange={(event) => {
                chooseRegime(event.currentTarget.value);
              }}
            />
          </Fieldset>
        )}
        {regime && (
          <Fieldset legend={D.outcome}>
            <RadioGroup
              name="cw-outcome"
              value={outcome}
              options={regime.outcomes.map((candidate) => ({
                label: candidate.label,
                value: candidate.id,
              }))}
              onChange={(event) => {
                setOutcome(event.currentTarget.value);
              }}
            />
          </Fieldset>
        )}
        {regime && regime.entityIds.length > 1 && (
          <Fieldset legend={D.entities}>
            {regime.entityIds.map((id) => (
              <Checkbox
                key={id}
                name="cw-entity"
                value={id}
                label={entityName(id)}
                isChecked={entityIds.includes(id)}
                onChange={(event) => {
                  const { checked } = event.currentTarget;
                  setEntityIds((current) =>
                    checked ? [...current, id] : current.filter((e) => e !== id),
                  );
                }}
              />
            ))}
          </Fieldset>
        )}
        {question && (
          <EventTimeFields
            question={question}
            zone={zone}
            date={eventDate}
            time={eventClock}
            onDate={setEventDate}
            onTime={setEventClock}
            future={future}
            notices={notices}
          />
        )}
        {props.classify && regime && (
          <DecisionPreview
            classify={props.classify}
            regimeId={regime.regimeId}
            outcome={outcome}
            entityIds={entityIds}
            statedAt={statedAt}
          />
        )}
        <Stack space="space.050">
          <Label htmlFor="cw-rationale">{D.rationale}</Label>
          <TextArea
            id="cw-rationale"
            value={rationale}
            onChange={(event) => {
              setRationale(event.currentTarget.value);
            }}
          />
          <CharacterCounter currentValue={rationale} maxCharacters={2000} inputId="cw-rationale" />
          <HelperMessage>{D.rationaleHelp}</HelperMessage>
        </Stack>
      </Stack>
    </ConfirmLegalAction>
  );
}
