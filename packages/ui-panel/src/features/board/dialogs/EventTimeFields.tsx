import { ErrorMessage, Fieldset, HelperMessage } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { PANEL_COPY } from '../../../copy';
import { DueTimeFields } from './DueTimeFields';

const D = PANEL_COPY.dialog.decision;

/** Why a stated event time cannot be recorded, or null when it can. */
export type EventTimeProblem = 'future' | 'before_awareness' | null;

/**
 * The time of the event a decision records, for a regime that counts from it
 * (ADR-42), such as a ransomware payment. It starts empty: a default of "now"
 * would quietly move the deadline later than the law puts it.
 */
export function EventTimeFields(props: {
  readonly question: { readonly label: string; readonly help: string | null };
  readonly zone: string;
  readonly date: string;
  readonly time: string;
  readonly onDate: (date: string) => void;
  readonly onTime: (time: string) => void;
  readonly problem: EventTimeProblem;
}) {
  const describedBy = [
    ...(props.question.help === null ? [] : ['cw-event-help']),
    ...(props.problem === 'future' ? ['cw-event-future'] : []),
    ...(props.problem === 'before_awareness' ? ['cw-event-early'] : []),
  ].join(' ');
  return (
    <Fieldset legend={props.question.label}>
      <Stack space="space.050">
        <DueTimeFields
          idPrefix="cw-event"
          zone={props.zone}
          date={props.date}
          time={props.time}
          onDate={props.onDate}
          onTime={props.onTime}
          {...(describedBy !== '' && { describedBy })}
          invalid={props.problem !== null}
        />
        {props.question.help !== null && (
          <HelperMessage>
            <span id="cw-event-help">{props.question.help}</span>
          </HelperMessage>
        )}
        {props.problem === 'future' && (
          <ErrorMessage>
            <span id="cw-event-future">{D.eventFuture}</span>
          </ErrorMessage>
        )}
        {props.problem === 'before_awareness' && (
          <ErrorMessage>
            <span id="cw-event-early">{D.eventBeforeAwareness}</span>
          </ErrorMessage>
        )}
      </Stack>
    </Fieldset>
  );
}
