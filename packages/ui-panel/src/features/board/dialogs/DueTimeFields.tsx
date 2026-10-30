import { DatePicker, TimePicker } from '@atlaskit/datetime-picker';
import { HelperMessage, Label } from '@atlaskit/form';
import { Box, Inline, Stack } from '@atlaskit/primitives/compiled';
import { cssMap } from '@atlaskit/css';
import { atLocalTime, zoneLabel } from '@clockwork/shared/time';
import { PANEL_COPY } from '../../../copy';

const styles = cssMap({ field: { minWidth: '0', flexGrow: 1 } });

/** The UTC instant of a local date and time, or null until both are chosen. */
export function toUtc(date: string, time: string, zone: string): string | null {
  return date === '' || time === '' ? null : atLocalTime(date, time, zone);
}

/** A deadline entered in the viewer's own zone, which the label names. */
export function DueTimeFields(props: {
  readonly idPrefix: string;
  readonly zone: string;
  readonly date: string;
  readonly time: string;
  readonly onDate: (date: string) => void;
  readonly onTime: (time: string) => void;
}) {
  const dateId = `${props.idPrefix}-date`;
  const timeId = `${props.idPrefix}-time`;
  const formatId = `${props.idPrefix}-date-format`;
  const zoneName = `${zoneLabel(new Date().toISOString(), props.zone)}, ${props.zone}`;
  return (
    <Inline space="space.100" shouldWrap>
      <Box xcss={styles.field}>
        <Stack space="space.050">
          <Label htmlFor={dateId}>{PANEL_COPY.dialog.date}</Label>
          <DatePicker
            id={dateId}
            value={props.date}
            onChange={props.onDate}
            locale="en-GB"
            aria-describedby={formatId}
            shouldShowCalendarButton
          />
          <HelperMessage testId={formatId}>
            <span id={formatId}>{PANEL_COPY.dialog.dateFormat}</span>
          </HelperMessage>
        </Stack>
      </Box>
      <Box xcss={styles.field}>
        <Stack space="space.050">
          <Label htmlFor={timeId}>{PANEL_COPY.dialog.time(zoneName)}</Label>
          <TimePicker
            id={timeId}
            value={props.time}
            onChange={props.onTime}
            timeIsEditable
            locale="en-GB"
          />
        </Stack>
      </Box>
    </Inline>
  );
}
