import type { CalendarId, Closure } from '@clockwork/shared/rules';
import {
  addCalendarDays,
  addDaysToDate,
  addHours,
  addMonths,
  atLocalTime,
  localDateOf,
} from '@clockwork/shared/time';
import { closedDayReason, type ClosedDayReason } from './calendars';

/** One step of the arithmetic behind a due instant, for "Explain this clock". */
export type DerivationStep =
  | { readonly kind: 'add_hours'; readonly hours: number; readonly at: string }
  | {
      readonly kind: 'add_calendar_days';
      readonly days: number;
      readonly zone: string;
      readonly at: string;
    }
  | {
      readonly kind: 'add_months';
      readonly months: number;
      readonly zone: string;
      readonly at: string;
      readonly clamped: boolean;
    }
  | { readonly kind: 'count_business_day'; readonly n: number; readonly date: string }
  | { readonly kind: 'skip_closed_day'; readonly date: string; readonly reason: ClosedDayReason }
  | {
      readonly kind: 'set_time_of_day';
      readonly date: string;
      readonly time: string;
      readonly zone: string;
      readonly at: string;
    };

export interface Duration {
  readonly amount: number;
  readonly unit: 'hours' | 'calendar_days' | 'business_days' | 'months';
  readonly calendar?: CalendarId | undefined;
}

export interface DueInput {
  readonly anchorAt: string;
  readonly duration: Duration;
  /** The regulator's zone: days, months and times of day are counted there. */
  readonly zone: string;
  /** Local `HH:mm` the deadline falls at, for day-based durations. */
  readonly dueTimeOfDay?: string | undefined;
  /** Count from the end of the anchor's calendar year (45 CFR 164.408(c)). */
  readonly fromYearEnd?: boolean | undefined;
  /**
   * The entity's zone. Where its year and the regulator's differ at the
   * anchor (New Year's Eve in Los Angeles, New Year's Day in New York), the
   * earlier year counts, so a breach is never logged a year late.
   */
  readonly entityZone?: string | undefined;
  readonly closures: readonly Closure[];
}

export interface DueResult {
  readonly dueAt: string;
  readonly steps: readonly DerivationStep[];
}

// A business-day deadline with no stated time ends with the last day
// (ARCHITECTURE.md §7.3).
const END_OF_DAY = '23:59:59';

function setTimeOfDay(
  at: string,
  time: string,
  zone: string,
): Extract<DerivationStep, { kind: 'set_time_of_day' }> {
  const date = localDateOf(at, zone);
  return { kind: 'set_time_of_day', date, time, zone, at: atLocalTime(date, time, zone) };
}

/** Counts open days strictly after the anchor's local date, so a closed-day anchor starts on the next open day. */
function businessDays(input: DueInput, calendar: CalendarId): DueResult {
  const steps: DerivationStep[] = [];
  let date = localDateOf(input.anchorAt, input.zone);
  let counted = 0;
  while (counted < input.duration.amount) {
    date = addDaysToDate(date, 1);
    const reason = closedDayReason(calendar, date, input.closures);
    if (reason) {
      steps.push({ kind: 'skip_closed_day', date, reason });
    } else {
      counted += 1;
      steps.push({ kind: 'count_business_day', n: counted, date });
    }
  }
  const time = input.dueTimeOfDay ?? END_OF_DAY;
  const at = atLocalTime(date, time, input.zone);
  steps.push({ kind: 'set_time_of_day', date, time, zone: input.zone, at });
  return { dueAt: at, steps };
}

type CalendarUnit = Exclude<Duration['unit'], 'business_days'>;
type CalendarStep = Extract<
  DerivationStep,
  { kind: 'add_hours' | 'add_calendar_days' | 'add_months' }
>;

function calendarStep(
  anchorAt: string,
  amount: number,
  unit: CalendarUnit,
  zone: string,
): CalendarStep {
  switch (unit) {
    case 'hours':
      return { kind: 'add_hours', hours: amount, at: addHours(anchorAt, amount) };
    case 'calendar_days':
      return {
        kind: 'add_calendar_days',
        days: amount,
        zone,
        at: addCalendarDays(anchorAt, amount, zone),
      };
    case 'months': {
      const { at, clamped } = addMonths(anchorAt, amount, zone);
      return { kind: 'add_months', months: amount, zone, at, clamped };
    }
  }
}

/**
 * The deterministic due instant for a clock and the steps that produced it
 * (ARCHITECTURE.md §7.3). No LLM, no wall clock: the same input always gives
 * the same instant (ADR-4).
 */
export function computeDue(input: DueInput): DueResult {
  if (input.fromYearEnd) {
    // The last second of the anchor's year, in the regulator's zone, written
    // as a time-of-day step so every surface can explain it.
    const year = Math.min(
      ...[input.zone, input.entityZone ?? input.zone].map((zone) =>
        Number(localDateOf(input.anchorAt, zone).slice(0, 4)),
      ),
    );
    const date = `${String(year)}-12-31`;
    const at = atLocalTime(date, END_OF_DAY, input.zone);
    const yearEnd: DerivationStep = {
      kind: 'set_time_of_day',
      date,
      time: END_OF_DAY,
      zone: input.zone,
      at,
    };
    const rest = computeDue({ ...input, anchorAt: at, fromYearEnd: false });
    return { dueAt: rest.dueAt, steps: [yearEnd, ...rest.steps] };
  }
  const { anchorAt, duration, zone } = input;
  if (duration.unit === 'business_days')
    return businessDays(input, duration.calendar ?? 'weekends');
  const step = calendarStep(anchorAt, duration.amount, duration.unit, zone);
  if (input.dueTimeOfDay === undefined) return { dueAt: step.at, steps: [step] };
  const timed = setTimeOfDay(step.at, input.dueTimeOfDay, zone);
  return { dueAt: timed.at, steps: [step, timed] };
}

export interface ReliefInput {
  readonly dueAt: string;
  /** The entity's zone and calendar: relief follows closed days where the entity is. */
  readonly zone: string;
  readonly calendar: CalendarId;
  readonly until: string;
  readonly closures: readonly Closure[];
}

export interface Relief {
  readonly latestAt: string;
  readonly closedDays: readonly { readonly date: string; readonly reason: ClosedDayReason }[];
}

/**
 * When a deadline falls on a closed day, the latest instant a rule's relief
 * permits: `until` on the next open day (CDR (EU) 2025/301 Art. 5(4)). Null when
 * the deadline falls on an open day.
 */
export function closedDayRelief(input: ReliefInput): Relief | null {
  const closedDays: { date: string; reason: ClosedDayReason }[] = [];
  let date = localDateOf(input.dueAt, input.zone);
  let reason = closedDayReason(input.calendar, date, input.closures);
  while (reason) {
    closedDays.push({ date, reason });
    date = addDaysToDate(date, 1);
    reason = closedDayReason(input.calendar, date, input.closures);
  }
  if (closedDays.length === 0) return null;
  return { latestAt: atLocalTime(date, input.until, input.zone), closedDays };
}
