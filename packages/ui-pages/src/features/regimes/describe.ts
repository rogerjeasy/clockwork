import type { Role } from '@clockwork/shared';
import {
  CALENDAR_LABELS,
  INCIDENT_FACTS,
  JURISDICTIONS,
  sectorTagLabel,
  type FactPath,
  isIncidentFactPath,
  type IncidentFactDefinition,
  type Predicate,
  type Regime,
  type RegimeClock,
  type RegimeObligation,
  regimeSchema,
} from '@clockwork/shared/rules';
import { REGIMES_COPY, SETTINGS_COPY } from '../../copy';

// A rule document in words (F1.3 L2). Pure, and read from the same document
// the engine evaluates, so the library and the clocks cannot disagree.

const C = REGIMES_COPY;

/**
 * The rule document the library serves as text (ADR-42), read with this
 * version's schema; null when this version cannot read it.
 */
export function ruleOf(document: string): Regime | null {
  try {
    const parsed = regimeSchema.safeParse(JSON.parse(document));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** One line of a predicate, indented under the group it belongs to. */
export interface PredicateLine {
  readonly depth: number;
  readonly text: string;
}

function factLabel(fact: FactPath): string {
  return isIncidentFactPath(fact) ? INCIDENT_FACTS[fact].label : C.facts[fact];
}

function valueLabel(fact: FactPath, value: string): string {
  if (fact === 'entity.sectorTags') return sectorTagLabel(value);
  if (fact === 'entity.jurisdictions') {
    return JURISDICTIONS.find((j) => j.id === value)?.label ?? value;
  }
  const definition: IncidentFactDefinition | undefined = fact.startsWith('entity.')
    ? undefined
    : INCIDENT_FACTS[fact as keyof typeof INCIDENT_FACTS];
  return definition?.options?.find((o) => o.id === value)?.label ?? value;
}

/** A predicate as indented lines: groups say "all" or "any", conditions say what they test. */
export function describePredicate(predicate: Predicate, depth = 0): PredicateLine[] {
  if ('all' in predicate || 'any' in predicate) {
    const parts = 'all' in predicate ? predicate.all : predicate.any;
    return [
      { depth, text: 'all' in predicate ? C.predicate.all : C.predicate.any },
      ...parts.flatMap((part) => describePredicate(part, depth + 1)),
    ];
  }
  if ('not' in predicate) {
    return [{ depth, text: C.predicate.not }, ...describePredicate(predicate.not, depth + 1)];
  }
  const fact = factLabel(predicate.fact);
  switch (predicate.op) {
    case 'anyOf':
    case 'noneOf': {
      const values = predicate.value.map((v) => valueLabel(predicate.fact, v)).join(', ');
      return [{ depth, text: C.predicate[predicate.op](fact, values) }];
    }
    case 'eq': {
      const value =
        typeof predicate.value === 'boolean'
          ? predicate.value
            ? C.predicate.yes
            : C.predicate.no
          : valueLabel(predicate.fact, predicate.value);
      return [{ depth, text: C.predicate.eq(fact, value) }];
    }
    default:
      return [{ depth, text: C.predicate[predicate.op](fact, String(predicate.value)) }];
  }
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A clock as one sentence: how long, from what, and when in the day. */
export function describeClock(clock: RegimeClock, regime: Regime): string {
  const { amount, unit, calendar } = clock.duration;
  const span =
    unit === 'hours'
      ? C.clock.hours(amount)
      : unit === 'calendar_days'
        ? C.clock.days(amount)
        : unit === 'business_days'
          ? C.clock.businessDays(amount, CALENDAR_LABELS[calendar ?? 'weekends'])
          : C.clock.months(amount);
  const at = clock.due_time_of_day === undefined ? '' : C.clock.at(clock.due_time_of_day);
  return `${span} ${clockFrom(clock, regime)}${at}`;
}

/** What a clock counts from, in words: an anchor, a dated event, or the year's end (ADR-41). */
function clockFrom(clock: RegimeClock, regime: Regime): string {
  const { anchor } = clock;
  if (clock.count_from === 'year_end') return C.clock.yearEnd;
  if (anchor.event === 'awareness') return C.clock.awareness;
  if (anchor.event === 'decision') {
    const stated = regime.trigger.event_time;
    return stated ? C.clock.statedTime(lowerFirst(stated.label)) : C.clock.decision;
  }
  return C.clock.submission(
    regime.obligations.find((o) => o.kind === anchor.of)?.label.toLowerCase() ?? anchor.of,
  );
}

/** The entities a notice is limited to, when the rule scopes it by entity facts (ADR-41). */
export function appliesOnly(obligation: RegimeObligation): string | null {
  if (obligation.applies_to === undefined) return null;
  return C.notice.only(
    describePredicate(obligation.applies_to)
      .map((line) => line.text)
      .join(' '),
  );
}

/** Notes that qualify a clock: a backstop, a soft target, a pause. */
export function clockNotes(clock: RegimeClock): string[] {
  return [
    ...(clock.backstop ? [C.clock.backstop] : []),
    ...(clock.mode === 'soft' ? [C.clock.soft] : []),
    ...(clock.pausable ? [C.clock.pausable] : []),
  ];
}

/** Whom a notice goes to. */
export function counterpartText(obligation: RegimeObligation, regime: Regime): string {
  return 'regulator' in obligation.counterpart
    ? C.notice.regulator(regime.short_name)
    : obligation.counterpart.party;
}

/** When a notice is required: on some outcomes, or whenever one is owed. */
export function requiredWhen(obligation: RegimeObligation, regime: Regime): string {
  if (obligation.when === undefined) return C.notice.whenNotifiable;
  return C.notice.when(
    obligation.when.map(
      (id) => regime.trigger.outcomes.find((o) => o.id === id)?.label.toLowerCase() ?? id,
    ),
  );
}

/** Roles as people read them. */
export const roleNames = (roles: readonly Role[]): string[] =>
  roles.map((role) => SETTINGS_COPY.roleLabels[role]);

/** The reminder thresholds as percentages, such as "50%". */
export function thresholds(regime: Regime): string[] {
  return regime.escalation_thresholds.map((t) => `${String(Math.round(t * 100))}%`);
}

/** The citation a rule element names, for its link. */
export function citation(regime: Regime, id: string) {
  return regime.citations.find((c) => c.id === id) ?? null;
}
