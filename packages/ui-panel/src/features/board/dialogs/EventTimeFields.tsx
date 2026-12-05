import { ErrorMessage, Fieldset, HelperMessage } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { PANEL_COPY } from '../../../copy';
import { DueTimeFields } from './DueTimeFields';

const D = PANEL_COPY.dialog.decision;

/**
 * The time of the event a decision records, for a regime that counts from it
 * (ADR-42), such as a ransomware payment. It starts empty: a default of "now"
 * would quietly move the deadline later than the law puts it. Only a time in
 * the future is refused; the notices say what an accepted time does.
 */
export function EventTimeFields(props: {
  readonly question: { readonly label: string; readonly help: string | null };
  readonly zone: string;
  readonly date: string;
  readonly time: string;
  readonly onDate: (date: string) => void;
  readonly onTime: (time: string) => void;
  readonly future: boolean;
  /** What the chosen time means, such as a deadline earlier than the incident's logging suggests. */
  readonly notices: readonly string[];
}) {
  const noticeId = (index: number) => `cw-event-notice-${String(index)}`;
  const describedBy = [
    ...(props.question.help === null ? [] : ['cw-event-help']),
    ...props.notices.map((_notice, index) => noticeId(index)),
    ...(props.future ? ['cw-event-future'] : []),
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
          invalid={props.future}
        />
        {props.question.help !== null && (
          <HelperMessage>
            <span id="cw-event-help">{props.question.help}</span>
          </HelperMessage>
        )}
        {props.notices.map((notice, index) => (
          <HelperMessage key={notice}>
            <span id={noticeId(index)}>{notice}</span>
          </HelperMessage>
        ))}
        {props.future && (
          <ErrorMessage>
            <span id="cw-event-future">{D.eventFuture}</span>
          </ErrorMessage>
        )}
      </Stack>
    </Fieldset>
  );
}
