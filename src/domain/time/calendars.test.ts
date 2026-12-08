import { describe, expect, it } from 'vitest';
import { closedDayReason, easterSunday, holidaysOf } from './calendars';

const dates = (calendar: Parameters<typeof holidaysOf>[0], year: number): string[] =>
  holidaysOf(calendar, year).map((holiday) => holiday.date);

describe('easterSunday', () => {
  it.each([
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2038, '2038-04-25'],
  ])('computes Easter Sunday %i', (year, expected) => {
    expect(easterSunday(year)).toBe(expected);
  });
});

describe('us-federal holidays (5 U.S.C. 6103)', () => {
  it('lists the eleven observed holidays of 2026', () => {
    expect(dates('us-federal', 2026)).toEqual([
      '2026-01-01',
      '2026-01-19',
      '2026-02-16',
      '2026-05-25',
      '2026-06-19',
      '2026-07-03',
      '2026-09-07',
      '2026-10-12',
      '2026-11-11',
      '2026-11-26',
      '2026-12-25',
    ]);
  });

  it('observes a Saturday holiday on the Friday and a Sunday holiday on the Monday', () => {
    expect(dates('us-federal', 2027)).toEqual(expect.arrayContaining(['2027-06-18', '2027-07-05']));
  });

  it("observes a Saturday New Year's Day on 31 December of the year before", () => {
    expect(closedDayReason('us-federal', '2021-12-31', [])).toEqual({
      kind: 'holiday',
      name: "New Year's Day",
    });
  });
});

describe('ie-public holidays', () => {
  it('lists the ten public holidays of 2027, without weekend substitution', () => {
    expect(dates('ie-public', 2027)).toEqual([
      '2027-01-01',
      '2027-02-01',
      '2027-03-17',
      '2027-03-29',
      '2027-05-03',
      '2027-06-07',
      '2027-08-02',
      '2027-10-25',
      '2027-12-25',
      '2027-12-26',
    ]);
  });

  it("puts St Brigid's Day on 1 February when that is a Friday, else the first Monday", () => {
    expect(dates('ie-public', 2030)).toContain('2030-02-01');
    expect(dates('ie-public', 2026)).toContain('2026-02-02');
  });
});

// The official list: https://www.gov.uk/bank-holidays (also as JSON at
// https://www.gov.uk/bank-holidays.json), England and Wales.
describe('uk-ew bank holidays', () => {
  it.each([
    [
      2026,
      [
        '2026-01-01',
        '2026-04-03',
        '2026-04-06',
        '2026-05-04',
        '2026-05-25',
        '2026-08-31',
        '2026-12-25',
        '2026-12-28',
      ],
    ],
    [
      2027,
      [
        '2027-01-01',
        '2027-03-26',
        '2027-03-29',
        '2027-05-03',
        '2027-05-31',
        '2027-08-30',
        '2027-12-27',
        '2027-12-28',
      ],
    ],
    [
      2028,
      [
        '2028-01-03',
        '2028-04-14',
        '2028-04-17',
        '2028-05-01',
        '2028-05-29',
        '2028-08-28',
        '2028-12-25',
        '2028-12-26',
      ],
    ],
  ])('lists the official dates of %i, substitute days included', (year, expected) => {
    expect(dates('uk-ew', year)).toEqual(expected);
  });

  it('moves a weekend Christmas and Boxing Day to the next weekdays no other holiday takes', () => {
    // 2027: Christmas on a Saturday, Boxing Day on a Sunday.
    expect(holidaysOf('uk-ew', 2027).slice(-2)).toEqual([
      { name: 'Christmas Day (substitute day)', date: '2027-12-27' },
      { name: 'Boxing Day (substitute day)', date: '2027-12-28' },
    ]);
    // 2022: Christmas on a Sunday, so its substitute follows Boxing Day on the Monday.
    expect(holidaysOf('uk-ew', 2022).slice(-2)).toEqual([
      { name: 'Boxing Day', date: '2022-12-26' },
      { name: 'Christmas Day (substitute day)', date: '2022-12-27' },
    ]);
  });
});

describe('national calendars', () => {
  it('names the holiday a closed day falls on', () => {
    expect(closedDayReason('de-national', '2027-05-17', [])).toEqual({
      kind: 'holiday',
      name: 'Whit Monday',
    });
    expect(closedDayReason('se-public', '2027-06-25', [])).toEqual({
      kind: 'holiday',
      name: 'Midsummer Eve',
    });
  });

  it("keeps King's Day on Saturday 26 April when 27 April is a Sunday", () => {
    expect(dates('nl-public', 2025)).toContain('2025-04-26');
  });

  it('keeps a holiday only in the years its law does', () => {
    // Store Bededag, abolished from 2024 (Bekendtgørelse nr. 270 af 7. marts 2023).
    expect(closedDayReason('dk-public', '2023-05-05', [])).toEqual({
      kind: 'holiday',
      name: 'Great Prayer Day',
    });
    expect(closedDayReason('dk-public', '2027-04-23', [])).toBeNull();
    // Christmas Eve in Poland from 2025 (Dz.U. 2024 poz. 1965).
    expect(closedDayReason('pl-public', '2024-12-24', [])).toBeNull();
    // St Francis of Assisi in Italy from 2026 (Legge 8 ottobre 2025, n. 151).
    expect(closedDayReason('it-public', '2025-10-03', [])).toBeNull();
    expect(dates('it-public', 2025)).not.toContain('2025-10-04');
    // Europe Day in Luxembourg from 2019.
    expect(dates('lu-public', 2018)).not.toContain('2018-05-09');
  });

  it('leaves out days that are not nationwide days off', () => {
    // Good Friday and Liberation Day in the Netherlands, Epiphany in Spain
    // (a region may replace it), Good Friday in Portugal (a town may keep it
    // on another day).
    expect(closedDayReason('nl-public', '2027-03-26', [])).toBeNull();
    expect(closedDayReason('nl-public', '2027-05-05', [])).toBeNull();
    expect(closedDayReason('es-national', '2027-01-06', [])).toBeNull();
    expect(closedDayReason('pt-public', '2027-03-26', [])).toBeNull();
  });
});

describe('closedDayReason', () => {
  it('reports weekends on every calendar', () => {
    expect(closedDayReason('weekends', '2026-11-21', [])).toEqual({ kind: 'weekend' });
    expect(closedDayReason('us-federal', '2026-11-22', [])).toEqual({ kind: 'weekend' });
  });

  it('names the holiday', () => {
    expect(closedDayReason('us-federal', '2026-11-26', [])).toEqual({
      kind: 'holiday',
      name: 'Thanksgiving Day',
    });
  });

  it('applies ad-hoc closures only to their own calendar', () => {
    const closures = [
      { calendar: 'us-federal', date: '2027-01-08', name: 'National day of mourning' },
    ] as const;
    expect(closedDayReason('us-federal', '2027-01-08', closures)).toEqual({
      kind: 'holiday',
      name: 'National day of mourning',
    });
    expect(closedDayReason('ie-public', '2027-01-08', closures)).toBeNull();
  });

  it('returns null for an open day', () => {
    expect(closedDayReason('weekends', '2026-11-26', [])).toBeNull();
  });
});
