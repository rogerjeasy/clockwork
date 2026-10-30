import type { CalendarId, Closure } from '@clockwork/shared/rules';
import { addDaysToDate, weekdayOf } from '@clockwork/shared/time';

/** A named closed day. */
export interface Holiday {
  readonly date: string;
  readonly name: string;
}

/** Why a day is closed for business-day counting. */
export type ClosedDayReason =
  { readonly kind: 'weekend' } | { readonly kind: 'holiday'; readonly name: string };

type DateRule = (year: number) => string;

const SATURDAY = 6;
const SUNDAY = 7;
const MONDAY = 1;
const THURSDAY = 4;
const FRIDAY = 5;

function ymd(year: number, month: number, day: number): string {
  return `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const fixed =
  (month: number, day: number): DateRule =>
  (year) =>
    ymd(year, month, day);

/** The nth given weekday of a month; n = -1 is the last one. */
const nthWeekday =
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

// 5 U.S.C. 6103(a), observed per 6103(b): a Saturday holiday on the Friday
// before, a Sunday holiday on the Monday after. These are the days the SEC is
// closed for Form 8-K General Instruction B.1.
const US_FEDERAL: readonly (readonly [string, DateRule])[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Birthday of Martin Luther King, Jr.', nthWeekday(1, MONDAY, 3)],
  ["Washington's Birthday", nthWeekday(2, MONDAY, 3)],
  ['Memorial Day', nthWeekday(5, MONDAY, -1)],
  ['Juneteenth National Independence Day', fixed(6, 19)],
  ['Independence Day', fixed(7, 4)],
  ['Labor Day', nthWeekday(9, MONDAY, 1)],
  ['Columbus Day', nthWeekday(10, MONDAY, 2)],
  ['Veterans Day', fixed(11, 11)],
  ['Thanksgiving Day', nthWeekday(11, THURSDAY, 4)],
  ['Christmas Day', fixed(12, 25)],
];

// Organisation of Working Time Act 1997, Schedule 2, with St Brigid's Day
// (S.I. 2022/50). No weekend substitution: fewer closed days only ever makes
// closed-day relief (CDR (EU) 2025/301 Art. 5(4)) end earlier, never later.
const IE_PUBLIC: readonly (readonly [string, DateRule])[] = [
  ["New Year's Day", fixed(1, 1)],
  [
    "St Brigid's Day",
    (year) =>
      weekdayOf(ymd(year, 2, 1)) === FRIDAY ? ymd(year, 2, 1) : nthWeekday(2, MONDAY, 1)(year),
  ],
  ["St Patrick's Day", fixed(3, 17)],
  ['Easter Monday', (year) => addDaysToDate(easterSunday(year), 1)],
  ['May Bank Holiday', nthWeekday(5, MONDAY, 1)],
  ['June Bank Holiday', nthWeekday(6, MONDAY, 1)],
  ['August Bank Holiday', nthWeekday(8, MONDAY, 1)],
  ['October Bank Holiday', nthWeekday(10, MONDAY, -1)],
  ['Christmas Day', fixed(12, 25)],
  ["St Stephen's Day", fixed(12, 26)],
];

function observedUs(date: string): string {
  const weekday = weekdayOf(date);
  if (weekday === SATURDAY) return addDaysToDate(date, -1);
  if (weekday === SUNDAY) return addDaysToDate(date, 1);
  return date;
}

/** The holidays of a calendar for one year, in date order (observed dates for us-federal). */
export function holidaysOf(calendar: CalendarId, year: number): readonly Holiday[] {
  switch (calendar) {
    case 'weekends':
      return [];
    case 'us-federal':
      return US_FEDERAL.map(([name, rule]) => ({ name, date: observedUs(rule(year)) }));
    case 'ie-public':
      return IE_PUBLIC.map(([name, rule]) => ({ name, date: rule(year) }));
  }
}

/** Why `date` is closed on `calendar`, or null when it is open for business. */
export function closedDayReason(
  calendar: CalendarId,
  date: string,
  closures: readonly Closure[],
): ClosedDayReason | null {
  const weekday = weekdayOf(date);
  if (weekday === SATURDAY || weekday === SUNDAY) return { kind: 'weekend' };
  const year = Number(date.slice(0, 4));
  // A Saturday New Year's Day is observed on 31 December of the year before.
  const holiday = [...holidaysOf(calendar, year), ...holidaysOf(calendar, year + 1)].find(
    (candidate) => candidate.date === date,
  );
  const closure = closures.find(
    (candidate) => candidate.calendar === calendar && candidate.date === date,
  );
  const name = holiday?.name ?? closure?.name;
  return name === undefined ? null : { kind: 'holiday', name };
}
