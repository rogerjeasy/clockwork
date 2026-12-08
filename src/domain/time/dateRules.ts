import { addDaysToDate, weekdayOf } from '@clockwork/shared/time';

/** Dates a holiday in a given year, or null in a year the holiday is not kept. */
export type DateRule = (year: number) => string | null;

/** A named holiday and the rule that dates it. */
export type HolidayRule = readonly [name: string, rule: DateRule];

// ISO weekdays, as `weekdayOf` returns them.
export const MONDAY = 1;
export const THURSDAY = 4;
export const FRIDAY = 5;
const SATURDAY = 6;
export const SUNDAY = 7;

/** A `yyyy-MM-dd` date. */
export function ymd(year: number, month: number, day: number): string {
  return `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Saturday or Sunday. */
export function isWeekend(date: string): boolean {
  const weekday = weekdayOf(date);
  return weekday === SATURDAY || weekday === SUNDAY;
}

/** The same date every year. */
export const fixed =
  (month: number, day: number): DateRule =>
  (year) =>
    ymd(year, month, day);

/** The first given weekday on or after a date, such as Midsummer Eve: the Friday from 19 June. */
export const weekdayFrom =
  (month: number, day: number, weekday: number): DateRule =>
  (year) => {
    const from = ymd(year, month, day);
    return addDaysToDate(from, (weekday - weekdayOf(from) + 7) % 7);
  };

/** The nth given weekday of a month; n = -1 is the last one. */
export const nthWeekday =
  (month: number, weekday: number, n: number): DateRule =>
  (year) => {
    if (n < 0) {
      // The 28th plus four days is always in the next month, December included.
      const nextMonth = addDaysToDate(ymd(year, month, 28), 4).slice(0, 8);
      const last = addDaysToDate(`${nextMonth}01`, -1);
      return addDaysToDate(last, -((weekdayOf(last) - weekday + 7) % 7));
    }
    const first = ymd(year, month, 1);
    return addDaysToDate(first, ((weekday - weekdayOf(first) + 7) % 7) + 7 * (n - 1));
  };

/** Easter Sunday in the Gregorian calendar (the anonymous Gregorian algorithm). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

/**
 * A movable feast, counted in days from Easter Sunday: Good Friday -2, Easter
 * Monday +1, Ascension +39, Whit Monday +50, Corpus Christi +60.
 */
export const fromEaster =
  (days: number): DateRule =>
  (year) =>
    addDaysToDate(easterSunday(year), days);

/** A holiday kept from `first` on, such as one a new law created. */
export const since =
  (first: number, rule: DateRule): DateRule =>
  (year) =>
    year >= first ? rule(year) : null;

/** A holiday kept until `last`, such as one a law abolished. */
export const until =
  (last: number, rule: DateRule): DateRule =>
  (year) =>
    year <= last ? rule(year) : null;
