import { describe, expect, it } from 'vitest';
import {
  formatDual,
  formatPlainDate,
  formatRelative,
  isUtcInstant,
  pickZoneLabel,
  toUtcInstant,
  zoneLabel,
} from './time';

const WINTER = '2026-11-14T04:44:00.000Z';
const SUMMER = '2026-07-14T04:44:00.000Z';

describe('zoneLabel', () => {
  it.each([
    ['Europe/Paris', WINTER, 'CET'],
    ['Europe/Paris', SUMMER, 'CEST'],
    ['Europe/London', SUMMER, 'BST'],
    ['America/New_York', WINTER, 'EST'],
    ['America/New_York', SUMMER, 'EDT'],
    ['Australia/Sydney', WINTER, 'AEDT'],
    ['UTC', WINTER, 'UTC'],
  ])('uses the common abbreviation for %s at %s', (zone, at, label) => {
    expect(zoneLabel(at, zone)).toBe(label);
  });

  it.each([
    ['Asia/Kolkata', WINTER, 'UTC+05:30'],
    ['Asia/Kathmandu', WINTER, 'UTC+05:45'],
    ['America/Sao_Paulo', WINTER, 'UTC-03:00'],
    ['Europe/Dublin', SUMMER, 'UTC+01:00'],
  ])('falls back to a UTC offset when %s has no abbreviation', (zone, at, label) => {
    expect(zoneLabel(at, zone)).toBe(label);
  });

  it('labels Greenwich time as GMT', () => {
    expect(zoneLabel(WINTER, 'Europe/London')).toBe('GMT');
  });
});

describe('formatDual', () => {
  it('shows local time with its zone, then UTC, as in DESIGN.md §7', () => {
    expect(formatDual(WINTER, 'Europe/Paris')).toBe('2026-11-14 05:44 CET (04:44 UTC)');
  });

  it('shows the UTC date too when the local date differs', () => {
    expect(formatDual('2026-11-14T23:30:00.000Z', 'Australia/Sydney')).toBe(
      '2026-11-15 10:30 AEDT (2026-11-14 23:30 UTC)',
    );
  });

  it('shows UTC once when the zone is UTC', () => {
    expect(formatDual(WINTER, 'UTC')).toBe('2026-11-14 04:44 UTC');
  });

  it('falls back to UTC for an unknown zone instead of throwing', () => {
    expect(formatDual(WINTER, 'Mars/Olympus')).toBe('2026-11-14 04:44 UTC');
  });

  it('crosses the spring-forward gap correctly', () => {
    expect(formatDual('2026-03-29T01:30:00.000Z', 'Europe/Paris')).toBe(
      '2026-03-29 03:30 CEST (01:30 UTC)',
    );
  });
});

describe('formatRelative', () => {
  it('describes past and future instants relative to now', () => {
    expect(formatRelative('2026-11-14T02:44:00.000Z', WINTER)).toBe('2 hours ago');
    expect(formatRelative('2026-11-14T05:14:00.000Z', WINTER)).toBe('in 30 minutes');
  });

  it('says "just now" within a minute either way, since server and browser clocks differ by seconds', () => {
    expect(formatRelative(WINTER, WINTER)).toBe('just now');
    expect(formatRelative('2026-11-14T04:44:20.000Z', WINTER)).toBe('just now');
    expect(formatRelative('2026-11-14T04:43:10.000Z', WINTER)).toBe('just now');
  });
});

describe('isUtcInstant', () => {
  it('accepts ISO-8601 UTC instants only', () => {
    expect(isUtcInstant(WINTER)).toBe(true);
    expect(isUtcInstant('2026-11-14T05:44:00+01:00')).toBe(false);
    expect(isUtcInstant('2026-02-30T00:00:00.000Z')).toBe(false);
    expect(isUtcInstant('soon')).toBe(false);
  });
});

describe('toUtcInstant', () => {
  it('normalises Jira timestamps with basic offsets to UTC', () => {
    expect(toUtcInstant('2026-11-14T05:44:00.000+0100')).toBe('2026-11-14T04:44:00.000Z');
  });

  it('keeps UTC instants as they are', () => {
    expect(toUtcInstant('2026-11-14T04:44:00.000Z')).toBe('2026-11-14T04:44:00.000Z');
  });

  it('rejects values without an offset, since their zone is unknown', () => {
    expect(toUtcInstant('2026-11-14T05:44:00')).toBeNull();
  });

  it('rejects values that are not dates', () => {
    expect(toUtcInstant('tomorrow')).toBeNull();
  });
});

describe('pickZoneLabel', () => {
  it('uses the first name that is not an offset', () => {
    expect(pickZoneLabel(['GMT+1', 'CET'], 60, '+01:00')).toBe('CET');
  });

  it('falls back to GMT for zero offset when the runtime only knows offsets (Chromium, Europe/Dublin)', () => {
    expect(pickZoneLabel(['GMT+0', 'GMT+0'], 0, '+00:00')).toBe('GMT');
  });

  it('falls back to a UTC offset otherwise', () => {
    expect(pickZoneLabel(['GMT+5:30'], 330, '+05:30')).toBe('UTC+05:30');
  });
});

describe('invalid input', () => {
  it('rejects an impossible date even when it carries an offset', () => {
    expect(toUtcInstant('2026-02-30T05:44:00+0100')).toBeNull();
  });

  it('describes an invalid instant as nothing rather than throwing', () => {
    expect(formatRelative('not a date', WINTER)).toBe('');
  });
});

describe('formatPlainDate', () => {
  it('shows a calendar date with its weekday, as business-day steps need', () => {
    expect(formatPlainDate('2026-11-27')).toBe('Fri 2026-11-27');
  });
});
