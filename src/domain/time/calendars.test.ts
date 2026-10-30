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
