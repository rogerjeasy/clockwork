import { Checkbox } from '@atlaskit/checkbox';
import { ErrorMessage, Fieldset, HelperMessage } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import type { Board, BoardObligation } from '@clockwork/shared';
import { usePlatform, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { PANEL_COPY } from '../../../copy';
import { titleOf } from '../format';
import { DueTimeFields, toUtc } from './DueTimeFields';

// A law-enforcement delay (45 CFR 164.412, ADR-41): the statement it rests
// on, the period a written one gives, and the breach's other notices, which
// the same statement delays. The server checks all of it again.

const P = PANEL_COPY.dialog.pause;
const RUNNING: ReadonlySet<BoardObligation['state']> = new Set(['running', 'due_soon']);

export type Statement = 'oral' | 'written';

/** The oral-statement limit the obligation's governing clock sets, if any. */
export function oralLimitOf(obligation: BoardObligation): number | null {
  const governing = obligation.clocks.find((clock) => clock.status === 'governing');
  return governing?.oralPauseLimitDays ?? null;
}

/** What the dialog does: pause, replace an oral statement with a written one, or resume. */
export type PauseMode = 'pause' | 'replace' | 'resume';

function actsOn(other: BoardObligation, mode: PauseMode): boolean {
  if (mode === 'pause') return RUNNING.has(other.state);
  if (mode === 'resume') return other.state === 'paused';
  return other.state === 'paused' && other.adjustments.activePause?.statement === 'oral';
}

/** The regime's other notices for the same entity that this action can take with it. */
export function companionsOf(
  board: Board,
  obligation: BoardObligation,
  mode: PauseMode,
): BoardObligation[] {
  return board.obligations.filter(
    (other) =>
      other.key !== obligation.key &&
      other.regime.id === obligation.regime.id &&
      other.entityId === obligation.entityId &&
      other.pausable &&
      actsOn(other, mode),
  );
}

export interface StatementValue {
  readonly statement: Statement | null;
  readonly setStatement: (statement: Statement) => void;
  readonly date: string;
  readonly time: string;
  readonly setDate: (date: string) => void;
  readonly setTime: (time: string) => void;
  readonly zone: string;
  readonly until: string | null;
  readonly untilPast: boolean;
  /** Whether the statement and its period are complete enough to send. */
  readonly ready: boolean;
}

export function useStatement(initial: Statement | null): StatementValue {
  const { timezone: zone } = usePlatformContext();
  const platform = usePlatform();
  const [statement, setStatement] = useState<Statement | null>(initial);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const until = statement === 'written' ? toUtc(date, time, zone) : null;
  const untilPast = until !== null && Date.parse(until) <= platform.now();
  return {
    statement,
    setStatement,
    date,
    time,
    setDate,
    setTime,
    zone,
    until,
    untilPast,
    ready: statement === 'oral' || (statement === 'written' && until !== null && !untilPast),
  };
}

/** Which statement the delay rests on and, for a written one, when its period ends. */
export function StatementFields(props: {
  readonly value: StatementValue;
  readonly oralLimitDays: number;
  /** False when a written statement is replacing an oral one: nothing to choose. */
  readonly choose: boolean;
}) {
  const { value } = props;
  return (
    <Stack space="space.200">
      {props.choose && (
        <Fieldset legend={P.statement}>
          <RadioGroup
            name="cw-statement"
            value={value.statement}
            options={[
              { label: P.oral, value: 'oral' },
              { label: P.written, value: 'written' },
            ]}
            onChange={(event) => {
              value.setStatement(event.currentTarget.value === 'written' ? 'written' : 'oral');
            }}
          />
          {value.statement === 'oral' && (
            <HelperMessage>{P.oralHelp(props.oralLimitDays)}</HelperMessage>
          )}
        </Fieldset>
      )}
      {value.statement === 'written' && (
        <Fieldset legend={P.until}>
          <Stack space="space.050">
            <DueTimeFields
              idPrefix="cw-until"
              zone={value.zone}
              date={value.date}
              time={value.time}
              onDate={value.setDate}
              onTime={value.setTime}
              {...(value.untilPast && { describedBy: 'cw-until-past', invalid: true })}
            />
            {value.untilPast && (
              <ErrorMessage>
                <span id="cw-until-past">{P.untilPast}</span>
              </ErrorMessage>
            )}
          </Stack>
        </Fieldset>
      )}
    </Stack>
  );
}

/** Act on the breach's other notices too; on by default, since one statement delays them all. */
export function TogetherField(props: {
  readonly others: readonly BoardObligation[];
  readonly resume: boolean;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  const n = props.others.length;
  return (
    <Stack space="space.050">
      <Checkbox
        name="cw-together"
        label={props.resume ? P.resumeTogether(n) : P.together(n)}
        isChecked={props.checked}
        onChange={(event) => {
          props.onChange(event.currentTarget.checked);
        }}
      />
      <HelperMessage>
        {props.resume
          ? props.others.map((other) => titleOf(other)).join(', ')
          : `${P.togetherHelp} ${props.others.map((other) => titleOf(other)).join(', ')}`}
      </HelperMessage>
    </Stack>
  );
}
