import { ErrorMessage, Fieldset, HelperMessage } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { SUBMISSION_SKEW_MS } from '@clockwork/shared/clock';
import { fromEpochMs, localDateOf, localTimeOf } from '@clockwork/shared/time';
import { usePlatform, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { DueTimeFields, toUtc } from './DueTimeFields';

const D = PANEL_COPY.dialog.decision;

/** When a recorded event happened, as the person enters it in their own zone (ADR-41). */
export interface EventTime {
  readonly date: string;
  readonly time: string;
  readonly setDate: (date: string) => void;
  readonly setTime: (time: string) => void;
  readonly zone: string;
  /** The UTC instant, or null until both fields are filled. */
  readonly at: string | null;
  /** The server refuses both with its own clock; these say why before it does. */
  readonly future: boolean;
  readonly beforeAwareness: boolean;
}

export function useEventTime(awarenessAt: string): EventTime {
  const { timezone: zone } = usePlatformContext();
  const platform = usePlatform();
  const [now] = useState(() => fromEpochMs(platform.now()));
  const [date, setDate] = useState(() => localDateOf(now, zone));
  const [time, setTime] = useState(() => localTimeOf(now, zone));
  const at = toUtc(date, time, zone);
  return {
    date,
    time,
    setDate,
    setTime,
    zone,
    at,
    future: at !== null && Date.parse(at) > platform.now() + SUBMISSION_SKEW_MS,
    beforeAwareness: at !== null && Date.parse(at) < Date.parse(awarenessAt),
  };
}

/** Asks when the event happened, with the regime's own question as the heading. */
export function EventTimeFields(props: { readonly question: string; readonly value: EventTime }) {
  const { value } = props;
  const describedBy = [
    'cw-event-help',
    ...(value.future ? ['cw-event-future'] : []),
    ...(value.beforeAwareness ? ['cw-event-early'] : []),
  ].join(' ');
  return (
    <Fieldset legend={props.question}>
      <Stack space="space.050">
        <DueTimeFields
          idPrefix="cw-event"
          zone={value.zone}
          date={value.date}
          time={value.time}
          onDate={value.setDate}
          onTime={value.setTime}
          describedBy={describedBy}
          invalid={value.future || value.beforeAwareness}
        />
        <HelperMessage>
          <span id="cw-event-help">{D.eventHelp}</span>
        </HelperMessage>
        {value.future && (
          <ErrorMessage>
            <span id="cw-event-future">{D.eventFuture}</span>
          </ErrorMessage>
        )}
        {value.beforeAwareness && (
          <ErrorMessage>
            <span id="cw-event-early">{D.eventEarly}</span>
          </ErrorMessage>
        )}
      </Stack>
    </Fieldset>
  );
}
