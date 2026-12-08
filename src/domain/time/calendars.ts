import type { CalendarId, Closure } from '@clockwork/shared/rules';
import { addDaysToDate, weekdayOf } from '@clockwork/shared/time';
import { isWeekend, type HolidayRule } from './dateRules';
import { IE_PUBLIC, UK_EW, US_FEDERAL } from './holidays';
import {
  AT_PUBLIC,
  BE_PUBLIC,
  DE_NATIONAL,
  DK_PUBLIC,
  ES_NATIONAL,
  FI_PUBLIC,
  FR_PUBLIC,
  IT_PUBLIC,
  LU_PUBLIC,
  NL_PUBLIC,
  PL_PUBLIC,
  PT_PUBLIC,
  SE_PUBLIC,
} from './holidaysEurope';

export { easterSunday } from './dateRules';

/** A named closed day. */
export interface Holiday {
  readonly date: string;
  readonly name: string;
}

/** Why a day is closed for business-day counting. */
export type ClosedDayReason =
  { readonly kind: 'weekend' } | { readonly kind: 'holiday'; readonly name: string };

const SATURDAY = 6;
const SUNDAY = 7;

/** Calendars whose holidays fall where their rules put them, weekends included. */
const AS_DATED = {
  'ie-public': IE_PUBLIC,
  'at-public': AT_PUBLIC,
  'be-public': BE_PUBLIC,
  'de-national': DE_NATIONAL,
  'dk-public': DK_PUBLIC,
  'es-national': ES_NATIONAL,
  'fi-public': FI_PUBLIC,
  'fr-public': FR_PUBLIC,
  'it-public': IT_PUBLIC,
  'lu-public': LU_PUBLIC,
  'nl-public': NL_PUBLIC,
  'pl-public': PL_PUBLIC,
  'pt-public': PT_PUBLIC,
  'se-public': SE_PUBLIC,
} as const satisfies Record<Exclude<CalendarId, 'weekends' | 'us-federal' | 'uk-ew'>, unknown>;

function dated(rules: readonly HolidayRule[], year: number): Holiday[] {
  return rules.flatMap(([name, rule]) => {
    const date = rule(year);
    return date === null ? [] : [{ name, date }];
  });
}

function observedUs(date: string): string {
  const weekday = weekdayOf(date);
  if (weekday === SATURDAY) return addDaysToDate(date, -1);
  if (weekday === SUNDAY) return addDaysToDate(date, 1);
  return date;
}

/**
 * England and Wales: a holiday on a weekend is kept on the next weekday that no
 * other holiday takes, so a Saturday Christmas and Sunday Boxing Day become
 * Monday and Tuesday, and a Sunday Christmas follows Monday's Boxing Day.
 * `holidays` must be in date order.
 */
function withSubstitutes(holidays: readonly Holiday[]): Holiday[] {
  const taken = new Set(holidays.filter((h) => !isWeekend(h.date)).map((h) => h.date));
  return holidays.map((holiday) => {
    if (!isWeekend(holiday.date)) return holiday;
    let date = holiday.date;
    while (isWeekend(date) || taken.has(date)) date = addDaysToDate(date, 1);
    taken.add(date);
    return { name: `${holiday.name} (substitute day)`, date };
  });
}

/**
 * The holidays of a calendar for one year, in date order: observed dates for
 * `us-federal`, substitute days for `uk-ew` (ADR-47).
 */
export function holidaysOf(calendar: CalendarId, year: number): readonly Holiday[] {
  return holidaysAsKept(calendar, year).toSorted((a, b) => a.date.localeCompare(b.date));
}

function holidaysAsKept(calendar: CalendarId, year: number): readonly Holiday[] {
  switch (calendar) {
    case 'weekends':
      return [];
    case 'us-federal':
      return dated(US_FEDERAL, year).map(({ name, date }) => ({ name, date: observedUs(date) }));
    case 'uk-ew':
      return withSubstitutes(dated(UK_EW, year));
    default:
      return dated(AS_DATED[calendar], year);
  }
}

/** Why `date` is closed on `calendar`, or null when it is open for business. */
export function closedDayReason(
  calendar: CalendarId,
  date: string,
  closures: readonly Closure[],
): ClosedDayReason | null {
  if (isWeekend(date)) return { kind: 'weekend' };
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
