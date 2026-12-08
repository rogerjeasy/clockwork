import { describe, expect, it } from 'vitest';
import { closedDayRelief, computeDue } from './due';

const NY = 'America/New_York';
const DUBLIN = 'Europe/Dublin';

describe('computeDue: hours', () => {
  it('adds elapsed hours and records one step', () => {
    expect(
      computeDue({
        anchorAt: '2026-11-14T01:44:00.000Z',
        duration: { amount: 4, unit: 'hours' },
        zone: DUBLIN,
        closures: [],
      }),
    ).toEqual({
      dueAt: '2026-11-14T05:44:00.000Z',
      steps: [{ kind: 'add_hours', hours: 4, at: '2026-11-14T05:44:00.000Z' }],
    });
  });
});

describe('computeDue: business days (SEC Form 8-K, General Instruction B.1)', () => {
  const sec = (anchorAt: string) =>
    computeDue({
      anchorAt,
      duration: { amount: 4, unit: 'business_days', calendar: 'us-federal' },
      zone: NY,
      dueTimeOfDay: '17:30',
      closures: [],
    });

  it('counts four open days after the determination, stepping over Thanksgiving', () => {
    // Determined Wednesday 25 Nov 2026, 10:00 EST.
    const result = sec('2026-11-25T15:00:00.000Z');
    expect(result.dueAt).toBe('2026-12-02T22:30:00.000Z');
    expect(result.steps).toEqual([
      {
        kind: 'skip_closed_day',
        date: '2026-11-26',
        reason: { kind: 'holiday', name: 'Thanksgiving Day' },
      },
      { kind: 'count_business_day', n: 1, date: '2026-11-27' },
      { kind: 'skip_closed_day', date: '2026-11-28', reason: { kind: 'weekend' } },
      { kind: 'skip_closed_day', date: '2026-11-29', reason: { kind: 'weekend' } },
      { kind: 'count_business_day', n: 2, date: '2026-11-30' },
      { kind: 'count_business_day', n: 3, date: '2026-12-01' },
      { kind: 'count_business_day', n: 4, date: '2026-12-02' },
      {
        kind: 'set_time_of_day',
        date: '2026-12-02',
        time: '17:30',
        zone: NY,
        at: '2026-12-02T22:30:00.000Z',
      },
    ]);
  });

  it('starts a Saturday determination on the next business day, which counts as day one', () => {
    expect(sec('2026-11-21T15:00:00.000Z').dueAt).toBe('2026-11-27T22:30:00.000Z');
  });

  it("uses the regulator's local date, not the UTC date", () => {
    // 23:30 EST on Tuesday 24 Nov is already Wednesday in UTC.
    expect(sec('2026-11-25T04:30:00.000Z').dueAt).toBe('2026-12-01T22:30:00.000Z');
  });

  it('honours ad-hoc closures on the calendar', () => {
    const result = computeDue({
      anchorAt: '2027-01-04T15:00:00.000Z',
      duration: { amount: 4, unit: 'business_days', calendar: 'us-federal' },
      zone: NY,
      dueTimeOfDay: '17:30',
      closures: [{ calendar: 'us-federal', date: '2027-01-06', name: 'National day of mourning' }],
    });
    expect(result.dueAt).toBe('2027-01-11T22:30:00.000Z');
  });

  it('ends the last weekday at 23:59:59 local when no calendar or time of day is set', () => {
    const result = computeDue({
      anchorAt: '2026-11-16T15:00:00.000Z',
      duration: { amount: 1, unit: 'business_days' },
      zone: NY,
      closures: [],
    });
    expect(result.dueAt).toBe('2026-11-18T04:59:59.000Z');
  });
});

// England and Wales working days (ADR-47), for UK business-day clocks such as
// the FCA and PRA final report once its rule ships.
describe('computeDue: business days on uk-ew', () => {
  const LONDON = 'Europe/London';
  const working = (
    anchorAt: string,
    amount: number,
    closures: Parameters<typeof computeDue>[0]['closures'] = [],
  ) =>
    computeDue({
      anchorAt,
      duration: { amount, unit: 'business_days', calendar: 'uk-ew' },
      zone: LONDON,
      closures,
    });

  it('steps over the Christmas and Boxing Day substitute days of 2027', () => {
    // Thursday 23 Dec 2027, 10:00 GMT: Friday counts, then the weekend and the
    // substitute Monday and Tuesday are closed.
    const result = working('2027-12-23T10:00:00.000Z', 4);
    expect(result.dueAt).toBe('2027-12-31T23:59:59.000Z');
    expect(result.steps.slice(1, 5)).toEqual([
      { kind: 'skip_closed_day', date: '2027-12-25', reason: { kind: 'weekend' } },
      { kind: 'skip_closed_day', date: '2027-12-26', reason: { kind: 'weekend' } },
      {
        kind: 'skip_closed_day',
        date: '2027-12-27',
        reason: { kind: 'holiday', name: 'Christmas Day (substitute day)' },
      },
      {
        kind: 'skip_closed_day',
        date: '2027-12-28',
        reason: { kind: 'holiday', name: 'Boxing Day (substitute day)' },
      },
    ]);
  });

  it('ends at 23:59:59 GMT after the clocks go back', () => {
    // Friday 29 Oct 2027, 09:00 BST; British Summer Time ends on Sunday 31 Oct.
    expect(working('2027-10-29T08:00:00.000Z', 2).dueAt).toBe('2027-11-02T23:59:59.000Z');
  });

  it('honours a one-off bank holiday added as a closure', () => {
    const jubilee = [
      { calendar: 'uk-ew', date: '2027-06-07', name: 'One-off bank holiday' },
    ] as const;
    expect(working('2027-06-04T10:00:00.000Z', 1, jubilee).dueAt).toBe('2027-06-08T22:59:59.000Z');
  });
});

describe('computeDue: calendar days', () => {
  it('keeps the wall-clock time across a DST change', () => {
    expect(
      computeDue({
        anchorAt: '2026-10-24T08:00:00.000Z',
        duration: { amount: 1, unit: 'calendar_days' },
        zone: DUBLIN,
        closures: [],
      }),
    ).toEqual({
      dueAt: '2026-10-25T09:00:00.000Z',
      steps: [{ kind: 'add_calendar_days', days: 1, zone: DUBLIN, at: '2026-10-25T09:00:00.000Z' }],
    });
  });

  it('moves to the time of day the rule sets', () => {
    const result = computeDue({
      anchorAt: '2026-10-24T08:00:00.000Z',
      duration: { amount: 2, unit: 'calendar_days' },
      zone: DUBLIN,
      dueTimeOfDay: '12:00',
      closures: [],
    });
    expect(result.dueAt).toBe('2026-10-26T12:00:00.000Z');
    expect(result.steps.at(-1)).toEqual({
      kind: 'set_time_of_day',
      date: '2026-10-26',
      time: '12:00',
      zone: DUBLIN,
      at: '2026-10-26T12:00:00.000Z',
    });
  });
});

describe('computeDue: Australia/Sydney daylight saving', () => {
  const SYDNEY = 'Australia/Sydney';

  it('keeps 10:00 local across the start of daylight saving for a month', () => {
    // 10:00 AEST on 15 Sep 2026; daylight saving starts on 4 Oct.
    expect(
      computeDue({
        anchorAt: '2026-09-15T00:00:00.000Z',
        duration: { amount: 1, unit: 'months' },
        zone: SYDNEY,
        closures: [],
      }).dueAt,
    ).toBe('2026-10-14T23:00:00.000Z');
  });

  it('keeps 10:00 local across the end of daylight saving for calendar days', () => {
    // 10:00 AEDT on 3 Apr 2027; daylight saving ends on 4 Apr.
    expect(
      computeDue({
        anchorAt: '2027-04-02T23:00:00.000Z',
        duration: { amount: 2, unit: 'calendar_days' },
        zone: SYDNEY,
        closures: [],
      }).dueAt,
    ).toBe('2027-04-05T00:00:00.000Z');
  });
});

describe('computeDue: months (DORA final report)', () => {
  it('clamps 31 January plus one month to the end of February and says so', () => {
    expect(
      computeDue({
        anchorAt: '2027-01-31T10:00:00.000Z',
        duration: { amount: 1, unit: 'months' },
        zone: DUBLIN,
        closures: [],
      }),
    ).toEqual({
      dueAt: '2027-02-28T10:00:00.000Z',
      steps: [
        {
          kind: 'add_months',
          months: 1,
          zone: DUBLIN,
          at: '2027-02-28T10:00:00.000Z',
          clamped: true,
        },
      ],
    });
  });
});

describe('computeDue: from the end of the calendar year (45 CFR 164.408(c))', () => {
  const annual = (anchorAt: string, zone = NY) =>
    computeDue({
      anchorAt,
      duration: { amount: 60, unit: 'calendar_days' },
      zone,
      fromYearEnd: true,
      closures: [],
    });

  it('counts 60 days from the last second of the year of discovery: 1 March', () => {
    expect(annual('2026-06-10T14:00:00.000Z')).toEqual({
      dueAt: '2027-03-02T04:59:59.000Z',
      steps: [
        {
          kind: 'set_time_of_day',
          date: '2026-12-31',
          time: '23:59:59',
          zone: NY,
          at: '2027-01-01T04:59:59.000Z',
        },
        { kind: 'add_calendar_days', days: 60, zone: NY, at: '2027-03-02T04:59:59.000Z' },
      ],
    });
  });

  it('ends on 29 February after a year followed by a leap year', () => {
    expect(annual('2027-05-01T12:00:00.000Z').dueAt).toBe('2028-03-01T04:59:59.000Z');
  });

  it('takes the year in the regulator’s zone: New Year’s Eve in New York is already 1 January in UTC', () => {
    expect(annual('2027-01-01T04:30:00.000Z').dueAt).toBe('2027-03-02T04:59:59.000Z');
  });

  it('takes the earlier year where the entity and the regulator disagree: still 2026 in Los Angeles', () => {
    // 22:30 PST on 31 December 2026 is already 2027 in New York.
    const result = computeDue({
      anchorAt: '2027-01-01T06:30:00.000Z',
      duration: { amount: 60, unit: 'calendar_days' },
      zone: NY,
      entityZone: 'America/Los_Angeles',
      fromYearEnd: true,
      closures: [],
    });
    expect(result.dueAt).toBe('2027-03-02T04:59:59.000Z');
    expect(
      computeDue({
        anchorAt: '2027-01-01T06:00:00.000Z',
        duration: { amount: 60, unit: 'calendar_days' },
        zone: 'America/Los_Angeles',
        entityZone: NY,
        fromYearEnd: true,
        closures: [],
      }).dueAt,
    ).toBe('2027-03-02T07:59:59.000Z');
  });

  it('applies a stated time of day on the last day', () => {
    const result = computeDue({
      anchorAt: '2026-06-10T14:00:00.000Z',
      duration: { amount: 60, unit: 'calendar_days' },
      zone: NY,
      fromYearEnd: true,
      dueTimeOfDay: '17:00',
      closures: [],
    });
    expect(result.dueAt).toBe('2027-03-01T22:00:00.000Z');
    expect(result.steps).toHaveLength(3);
  });

  it('counts business days from the year end too', () => {
    const result = computeDue({
      anchorAt: '2026-06-10T14:00:00.000Z',
      duration: { amount: 1, unit: 'business_days', calendar: 'us-federal' },
      zone: NY,
      fromYearEnd: true,
      closures: [],
    });
    // 1 January 2027 is New Year's Day; Saturday and Sunday follow.
    expect(result.dueAt).toBe('2027-01-05T04:59:59.000Z');
  });
});

describe('closedDayRelief (CDR (EU) 2025/301 Art. 5(4))', () => {
  const relief = (dueAt: string) =>
    closedDayRelief({ dueAt, zone: DUBLIN, calendar: 'ie-public', until: '12:00', closures: [] });

  it('lets a Saturday deadline be met by noon on Monday', () => {
    expect(relief('2026-11-14T05:44:00.000Z')).toEqual({
      latestAt: '2026-11-16T12:00:00.000Z',
      closedDays: [
        { date: '2026-11-14', reason: { kind: 'weekend' } },
        { date: '2026-11-15', reason: { kind: 'weekend' } },
      ],
    });
  });

  it('steps over a bank holiday after the weekend', () => {
    // Easter Saturday 2027 is 27 March; Easter Monday 29 March is a public holiday.
    expect(relief('2027-03-27T09:00:00.000Z')?.latestAt).toBe('2027-03-30T11:00:00.000Z');
  });

  it('gives no relief when the deadline falls on an open day', () => {
    expect(relief('2026-11-13T05:44:00.000Z')).toBeNull();
  });
});
