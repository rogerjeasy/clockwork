import { describe, expect, it } from 'vitest';
import { periodOf } from './period';

// A Saturday in November, 04:50 UTC.
const NOW = '2026-11-14T04:50:00.000Z';

describe('the period a portfolio report covers', () => {
  it('rolls back 30 and 90 days from now', () => {
    expect(periodOf('last_30_days', NOW, 'UTC')).toEqual({
      id: 'last_30_days',
      start: '2026-10-15T04:50:00.000Z',
      end: NOW,
      zone: 'UTC',
    });
    expect(periodOf('last_90_days', NOW, 'UTC').start).toBe('2026-08-16T04:50:00.000Z');
  });

  it('keeps the wall-clock time across a DST change in the caller’s zone', () => {
    // 04:50 GMT in Dublin today, so 04:50 IST (03:50 UTC) on 16 August.
    expect(periodOf('last_90_days', NOW, 'Europe/Dublin').start).toBe('2026-08-16T03:50:00.000Z');
  });

  it('rolls back twelve months', () => {
    expect(periodOf('last_12_months', NOW, 'UTC').start).toBe('2025-11-14T04:50:00.000Z');
  });

  it('starts this quarter at local midnight on its first day', () => {
    // Dublin is on summer time (UTC+1) on 1 October.
    expect(periodOf('quarter_to_date', NOW, 'Europe/Dublin')).toMatchObject({
      start: '2026-09-30T23:00:00.000Z',
      end: NOW,
    });
  });

  it('covers the whole previous quarter', () => {
    expect(periodOf('previous_quarter', NOW, 'UTC')).toMatchObject({
      start: '2026-07-01T00:00:00.000Z',
      end: '2026-10-01T00:00:00.000Z',
    });
  });

  it('goes back into the previous year from the first quarter', () => {
    expect(periodOf('previous_quarter', '2026-02-10T12:00:00.000Z', 'UTC')).toMatchObject({
      start: '2025-10-01T00:00:00.000Z',
      end: '2026-01-01T00:00:00.000Z',
    });
  });

  it('runs from 1 January to now, or across the whole previous year', () => {
    expect(periodOf('year_to_date', NOW, 'America/New_York')).toMatchObject({
      start: '2026-01-01T05:00:00.000Z',
      end: NOW,
    });
    expect(periodOf('previous_year', NOW, 'UTC')).toMatchObject({
      start: '2025-01-01T00:00:00.000Z',
      end: '2026-01-01T00:00:00.000Z',
    });
  });

  it('reads the date in the caller’s zone: early on 1 Jan in Auckland is still December in UTC', () => {
    expect(periodOf('quarter_to_date', '2025-12-31T12:00:00.000Z', 'Pacific/Auckland')).toEqual({
      id: 'quarter_to_date',
      start: '2025-12-31T11:00:00.000Z',
      end: '2025-12-31T12:00:00.000Z',
      zone: 'Pacific/Auckland',
    });
  });
});
