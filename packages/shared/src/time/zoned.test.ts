import { Settings } from 'luxon';
import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  addDaysToDate,
  addHours,
  addMonths,
  atLocalTime,
  fromEpochMs,
  isIsoDate,
  isValidZone,
  localDateOf,
  localTimeOf,
  toEpochMs,
  weekdayOf,
} from './zoned';

describe('addHours', () => {
  it('throws on an instant that is not valid rather than returning text', () => {
    expect(() => addHours('2026-02-30T00:00:00.000Z', 1)).toThrow(RangeError);
  });

  it('adds elapsed hours in UTC, so a DST change cannot shift the result', () => {
    // Europe/Dublin falls back on 2026-10-25 at 02:00 local.
    expect(addHours('2026-10-24T23:30:00.000Z', 24)).toBe('2026-10-25T23:30:00.000Z');
  });
});

describe('addCalendarDays', () => {
  it('keeps the wall-clock time across a DST change', () => {
    // 09:00 IST (UTC+1) on 24 Oct, plus 1 day, is 09:00 GMT on 25 Oct.
    expect(addCalendarDays('2026-10-24T08:00:00.000Z', 1, 'Europe/Dublin')).toBe(
      '2026-10-25T09:00:00.000Z',
    );
  });

  it('keeps milliseconds, as Jira timestamps carry them', () => {
    expect(addCalendarDays('2026-11-14T00:12:34.567Z', 1, 'Europe/Dublin')).toBe(
      '2026-11-15T00:12:34.567Z',
    );
  });

  it('moves a time that falls in the spring-forward gap to the next valid instant', () => {
    // 02:30 does not exist in New York on 2027-03-14; 03:30 EDT is the next valid time.
    expect(addCalendarDays('2027-03-13T07:30:00.000Z', 1, 'America/New_York')).toBe(
      '2027-03-14T07:30:00.000Z',
    );
  });
});

describe('addMonths', () => {
  it('keeps the day of month and the wall-clock time', () => {
    expect(addMonths('2026-11-14T04:44:00.000Z', 1, 'Europe/Dublin')).toEqual({
      at: '2026-12-14T04:44:00.000Z',
      clamped: false,
    });
  });

  it('clamps to the last day of a shorter month and says so', () => {
    expect(addMonths('2027-01-31T10:00:00.000Z', 1, 'Europe/Dublin')).toEqual({
      at: '2027-02-28T10:00:00.000Z',
      clamped: true,
    });
  });

  it('clamps to 29 February in a leap year', () => {
    expect(addMonths('2028-01-31T10:00:00.000Z', 1, 'Europe/Dublin').at).toBe(
      '2028-02-29T10:00:00.000Z',
    );
  });

  it('reads the day of month in the given zone, not in UTC', () => {
    // 23:30 UTC on 31 Mar is 00:30 IST on 1 Apr in Dublin, so the result is 1 May.
    expect(addMonths('2027-03-31T23:30:00.000Z', 1, 'Europe/Dublin')).toEqual({
      at: '2027-04-30T23:30:00.000Z',
      clamped: false,
    });
  });
});

describe('localTimeOf', () => {
  it('gives the wall-clock time in a zone, to the minute', () => {
    expect(localTimeOf('2026-11-14T23:30:59.000Z', 'Australia/Sydney')).toBe('10:30');
    expect(localTimeOf('2026-11-14T04:50:00.000Z', 'Europe/Paris')).toBe('05:50');
  });
});

describe('localDateOf', () => {
  it('gives the calendar date in the zone', () => {
    expect(localDateOf('2026-11-14T23:30:00.000Z', 'Australia/Sydney')).toBe('2026-11-15');
    expect(localDateOf('2026-11-14T23:30:00.000Z', 'America/New_York')).toBe('2026-11-14');
  });
});

describe('plain dates', () => {
  it('adds days across a month end', () => {
    expect(addDaysToDate('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDaysToDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('gives the ISO weekday, Monday 1 to Sunday 7', () => {
    expect(weekdayOf('2026-11-16')).toBe(1);
    expect(weekdayOf('2026-11-22')).toBe(7);
  });

  it('recognises real ISO dates only', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-2-3')).toBe(false);
  });
});

describe('atLocalTime', () => {
  it('turns a local date and time into a UTC instant', () => {
    expect(atLocalTime('2026-11-20', '17:30', 'America/New_York')).toBe('2026-11-20T22:30:00.000Z');
  });

  it('accepts seconds', () => {
    expect(atLocalTime('2026-07-01', '23:59:59', 'Europe/Dublin')).toBe('2026-07-01T22:59:59.000Z');
  });

  it('moves a time in the spring-forward gap to the next valid instant', () => {
    expect(atLocalTime('2027-03-14', '02:30', 'America/New_York')).toBe('2027-03-14T07:30:00.000Z');
  });

  // Luxon guesses a local time's offset from the zone's offset at the current
  // moment, so these run with its clock on each side of the change: a deadline
  // must not depend on when it is computed (ADR-4).
  const atNow = (iso: string, run: () => void) => {
    const real = Settings.now;
    Settings.now = () => Date.parse(iso);
    try {
      run();
    } finally {
      Settings.now = real;
    }
  };

  it('takes the earlier instant when a fall-back time occurs twice, whenever it is computed', () => {
    // 01:30 happens twice in New York on 2026-11-01; the EDT one comes first.
    for (const now of ['2026-07-01T12:00:00.000Z', '2026-12-01T12:00:00.000Z']) {
      atNow(now, () => {
        expect(atLocalTime('2026-11-01', '01:30', 'America/New_York')).toBe(
          '2026-11-01T05:30:00.000Z',
        );
      });
    }
  });

  it('refuses a zone that does not exist rather than guess an instant', () => {
    expect(() => atLocalTime('2026-11-01', '01:30', 'Mars/Olympus')).toThrow(RangeError);
  });

  it('moves a time in the spring-forward gap forward by the gap, whenever it is computed', () => {
    // 02:30 does not exist in New York on 2026-03-08; it reads as 03:30 EDT.
    for (const now of ['2026-07-01T12:00:00.000Z', '2026-12-01T12:00:00.000Z']) {
      atNow(now, () => {
        expect(atLocalTime('2026-03-08', '02:30', 'America/New_York')).toBe(
          '2026-03-08T07:30:00.000Z',
        );
      });
    }
  });
});

describe('epoch conversion', () => {
  it('round-trips an instant through milliseconds', () => {
    const iso = '2026-11-14T04:44:00.000Z';
    expect(fromEpochMs(toEpochMs(iso))).toBe(iso);
  });
});

describe('isValidZone', () => {
  it('accepts IANA zones and rejects anything else', () => {
    expect(isValidZone('Europe/Dublin')).toBe(true);
    expect(isValidZone('Mars/Olympus')).toBe(false);
    expect(isValidZone('CET+1')).toBe(false);
  });
});
