import { DateTime, FixedOffsetZone, IANAZone } from 'luxon';

// Zone-aware arithmetic for the rule engine (ARCHITECTURE.md §7.3). Instants in
// and out are UTC ISO-8601 strings; plain dates are `yyyy-MM-dd`.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'utc' });
}

const UTC_ISO = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'";
const DATE = 'yyyy-MM-dd';

function toUtcIso(value: DateTime): string {
  // A deadline must never degrade to the text "Invalid DateTime".
  if (!value.isValid) throw new RangeError(`Invalid instant: ${String(value.invalidExplanation)}`);
  return value.toUTC().toFormat(UTC_ISO);
}

function date(isoDate: string): DateTime {
  return DateTime.fromISO(isoDate, { zone: 'utc' });
}

/**
 * Builds a local wall-clock time in `zone`. Luxon moves a time in a spring-forward
 * gap forward by the gap, which is the "next valid instant" ARCHITECTURE.md §7.3
 * asks for. For a fall-back time that occurs twice it takes the earlier
 * instant, the conservative reading for a deadline.
 */
function local(isoDate: string, time: string, zone: string): DateTime {
  const [hour = 0, minute = 0, seconds = 0] = time.split(':').map(Number);
  const second = Math.floor(seconds);
  const millisecond = Math.round((seconds - second) * 1000);
  const day = date(isoDate);
  const fields = {
    year: day.year,
    month: day.month,
    day: day.day,
    hour,
    minute,
    second,
    millisecond,
  };
  const guess = DateTime.fromObject(fields, { zone });
  if (!guess.isValid) return guess;
  // Luxon guesses the offset from the zone's offset at the current moment, so a
  // repeated hour would resolve by the date it is computed on (ADR-4). Read the
  // time with each offset the zone has around that day and keep the earliest
  // reading that shows this wall time; a time in a gap shows under neither.
  const readings = [guess.minus({ days: 1 }).offset, guess.plus({ days: 1 }).offset]
    .map((offset) =>
      DateTime.fromObject(fields, { zone: FixedOffsetZone.instance(offset) }).setZone(zone),
    )
    .filter((reading) => reading.hour === hour && reading.minute === minute);
  return readings.reduce(
    (earliest, reading) => (reading < earliest ? reading : earliest),
    readings[0] ?? guess,
  );
}

/** True when `value` is a `yyyy-MM-dd` string naming a real calendar date. */
export function isIsoDate(value: string): boolean {
  return ISO_DATE.test(value) && date(value).isValid;
}

/** True when `zone` is an IANA time-zone name such as `Europe/Dublin`. */
export function isValidZone(zone: string): boolean {
  return IANAZone.isValidZone(zone);
}

/** Milliseconds since the epoch for a UTC instant. */
export function toEpochMs(iso: string): number {
  return utc(iso).toMillis();
}

/** The UTC instant for milliseconds since the epoch. */
export function fromEpochMs(ms: number): string {
  return toUtcIso(DateTime.fromMillis(ms, { zone: 'utc' }));
}

/** Adds elapsed hours. Time zones and DST cannot affect the result. */
export function addHours(iso: string, hours: number): string {
  return toUtcIso(utc(iso).plus({ hours }));
}

/** Adds calendar days in `zone`, keeping the local wall-clock time. */
export function addCalendarDays(iso: string, days: number, zone: string): string {
  const start = utc(iso).setZone(zone);
  const target = date(start.toFormat(DATE)).plus({ days });
  return toUtcIso(local(target.toFormat(DATE), start.toFormat('HH:mm:ss.SSS'), zone));
}

/**
 * Adds calendar months in `zone`, keeping the day of month and wall-clock time,
 * and clamping to the last day of a shorter month (31 Jan + 1 month = 28 Feb).
 */
export function addMonths(
  iso: string,
  months: number,
  zone: string,
): { readonly at: string; readonly clamped: boolean } {
  const start = utc(iso).setZone(zone);
  const target = start.plus({ months });
  return { at: toUtcIso(target), clamped: target.day !== start.day };
}

/** The calendar date of an instant in `zone`. */
export function localDateOf(iso: string, zone: string): string {
  return utc(iso).setZone(zone).toFormat(DATE);
}

/** The wall-clock time of an instant in `zone`, as `HH:mm`. */
export function localTimeOf(iso: string, zone: string): string {
  return utc(iso).setZone(zone).toFormat('HH:mm');
}

/** Adds days to a plain date. */
export function addDaysToDate(isoDate: string, days: number): string {
  return date(isoDate).plus({ days }).toFormat(DATE);
}

/** The ISO weekday of a plain date: Monday 1 to Sunday 7. */
export function weekdayOf(isoDate: string): number {
  return date(isoDate).weekday;
}

/** The UTC instant of a local date and `HH:mm` or `HH:mm:ss` time in `zone`. */
export function atLocalTime(isoDate: string, time: string, zone: string): string {
  return toUtcIso(local(isoDate, time, zone));
}
