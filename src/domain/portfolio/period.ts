import type { PortfolioPeriod } from '@clockwork/shared';
import { addCalendarDays, addMonths, atLocalTime, localDateOf } from '@clockwork/shared/time';

/** The instants a report covers: incidents whose awareness falls in [start, end). */
export interface Period {
  readonly id: PortfolioPeriod;
  readonly start: string;
  readonly end: string;
  readonly zone: string;
}

/** Local midnight on the first day of the quarter `offset` quarters from the one `now` is in. */
function quarterStart(now: string, zone: string, offset: number): string {
  const [year, month] = localDateOf(now, zone).split('-').map(Number) as [number, number];
  const index = year * 4 + Math.floor((month - 1) / 3) + offset;
  const first = `${String(Math.floor(index / 4))}-${String((index % 4) * 3 + 1).padStart(2, '0')}-01`;
  return atLocalTime(first, '00:00', zone);
}

/** Local midnight on 1 January, `offset` years from the year `now` is in. */
function yearStart(now: string, zone: string, offset: number): string {
  const year = Number(localDateOf(now, zone).slice(0, 4)) + offset;
  return atLocalTime(`${String(year)}-01-01`, '00:00', zone);
}

/**
 * The period a report covers, at `now` in the caller's zone. Rolling periods
 * end now; calendar ones follow the caller's calendar, since a board reports
 * by its own quarters.
 */
export function periodOf(id: PortfolioPeriod, now: string, zone: string): Period {
  const span = (start: string, end = now): Period => ({ id, start, end, zone });
  switch (id) {
    case 'last_30_days':
      return span(addCalendarDays(now, -30, zone));
    case 'last_90_days':
      return span(addCalendarDays(now, -90, zone));
    case 'last_12_months':
      return span(addMonths(now, -12, zone).at);
    case 'quarter_to_date':
      return span(quarterStart(now, zone, 0));
    case 'previous_quarter':
      return span(quarterStart(now, zone, -1), quarterStart(now, zone, 0));
    case 'year_to_date':
      return span(yearStart(now, zone, 0));
    case 'previous_year':
      return span(yearStart(now, zone, -1), yearStart(now, zone, 0));
  }
}
