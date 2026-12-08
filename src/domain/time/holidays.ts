import {
  FRIDAY,
  MONDAY,
  THURSDAY,
  fixed,
  fromEaster,
  nthWeekday,
  ymd,
  type HolidayRule,
} from './dateRules';
import { weekdayOf } from '@clockwork/shared/time';

// 5 U.S.C. 6103(a), observed per 6103(b): a Saturday holiday on the Friday
// before, a Sunday holiday on the Monday after. These are the days the SEC is
// closed for Form 8-K General Instruction B.1.
export const US_FEDERAL: readonly HolidayRule[] = [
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
export const IE_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  [
    "St Brigid's Day",
    (year) =>
      weekdayOf(ymd(year, 2, 1)) === FRIDAY ? ymd(year, 2, 1) : nthWeekday(2, MONDAY, 1)(year),
  ],
  ["St Patrick's Day", fixed(3, 17)],
  ['Easter Monday', fromEaster(1)],
  ['May Bank Holiday', nthWeekday(5, MONDAY, 1)],
  ['June Bank Holiday', nthWeekday(6, MONDAY, 1)],
  ['August Bank Holiday', nthWeekday(8, MONDAY, 1)],
  ['October Bank Holiday', nthWeekday(10, MONDAY, -1)],
  ['Christmas Day', fixed(12, 25)],
  ["St Stephen's Day", fixed(12, 26)],
];

// England and Wales bank holidays: the Banking and Financial Dealings Act
// 1971, Schedule 1, with New Year's Day and the weekend substitutes by Royal
// Proclamation, as https://www.gov.uk/bank-holidays lists them. The substitute
// days are bank holidays in law, so `calendars.ts` moves a weekend holiday to
// the next free weekday. One-off holidays (a coronation, a jubilee, a state
// funeral) are proclaimed a year or so ahead; a site adds them as closures.
// Scotland and Northern Ireland have other bank holidays and are not covered.
export const UK_EW: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Good Friday', fromEaster(-2)],
  ['Easter Monday', fromEaster(1)],
  ['Early May bank holiday', nthWeekday(5, MONDAY, 1)],
  ['Spring bank holiday', nthWeekday(5, MONDAY, -1)],
  ['Summer bank holiday', nthWeekday(8, MONDAY, -1)],
  ['Christmas Day', fixed(12, 25)],
  ['Boxing Day', fixed(12, 26)],
];
