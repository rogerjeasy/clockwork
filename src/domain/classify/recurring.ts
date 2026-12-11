import {
  INCIDENT_FACTS,
  isIncidentFactPath,
  predicateFacts,
  type Entity,
  type FactPath,
  type IncidentFactDefinition,
  type IncidentFactPath,
  type Regime,
} from '@clockwork/shared/rules';
import { addMonths, toEpochMs } from '@clockwork/shared/time';
import type { Decision } from '../obligations/decisions';
import { entityFacts, evaluatePredicate, type FactValues } from '../rules/predicate';
import { assess, type Assessment } from './assess';
import type { BasisFact } from './basis';

/** A fact as recurring incidents combine it: a resolved fact or one a decision rested on. */
export type RecurringFact = Pick<BasisFact, 'path' | 'entityId' | 'value' | 'bound'>;

/** Another incident, as its evidence records it. */
export interface PastIncident {
  readonly issueKey: string;
  /** Its awareness anchor, taken as when it occurred. */
  readonly awarenessAt: string;
  readonly decisions: readonly Decision[];
  /** Its latest recorded apparent root cause; null when none is recorded. */
  readonly rootCause: string | null;
}

export interface RecurringInput {
  readonly regime: Regime;
  /** The entities the regime is in force for on this incident. */
  readonly entities: readonly Entity[];
  readonly current: {
    readonly issueKey: string;
    readonly awarenessAt: string;
    /** This incident's facts as they stand, the apparent root cause among them. */
    readonly facts: readonly RecurringFact[];
    readonly decisions: readonly Decision[];
  };
  /** Other incidents the caller can read; drills already left out. */
  readonly others: readonly PastIncident[];
  readonly now: string;
}

export interface Occurrence {
  readonly issueKey: string;
  readonly awarenessAt: string;
}

export type RecurringEntity =
  /** Outside the rule, such as a microenterprise. */
  | { readonly entityId: string; readonly status: 'excluded' }
  /** This incident is already decided notifiable for the entity. */
  | { readonly entityId: string; readonly status: 'major_alone' }
  /** This incident occurred before the window, so it cannot recur with the ones in it. */
  | { readonly entityId: string; readonly status: 'out_of_window' }
  | {
      readonly entityId: string;
      readonly status: 'too_few';
      readonly occurrences: readonly Occurrence[];
    }
  | {
      readonly entityId: string;
      readonly status: 'assessed';
      /** Oldest first: the first is the one the report's "first occurrence" names. */
      readonly occurrences: readonly Occurrence[];
      /** The checklist's facts, combined across the occurrences. */
      readonly facts: readonly RecurringFact[];
      readonly assessment: Assessment;
    };

export interface RecurringAssessment {
  readonly regimeId: string;
  /** The outcome the incidents together count as when they meet the criteria. */
  readonly outcome: string;
  /** This incident's apparent root cause; null until a person records it. */
  readonly rootCause: string | null;
  /** The earliest an occurrence may be and still count. */
  readonly windowStart: string;
  /** Empty while the root cause is unknown. */
  readonly entities: readonly RecurringEntity[];
}

/** The fact that names an incident's apparent root cause. */
export const ROOT_CAUSE_FACT = 'incident.apparentRootCause' satisfies IncidentFactPath;

// Member States may repeat across incidents: the most any one saw is the least
// they saw together.
const DISTINCT: ReadonlySet<string> = new Set(['incident.memberStatesAffected']);

const normalise = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

/** Whether two apparent root causes are the same, ignoring case and spacing. */
export function sameRootCause(a: string, b: string): boolean {
  return normalise(a) === normalise(b);
}

function latestOn(decisions: readonly Decision[], regimeId: string, entityId: string) {
  return decisions
    .filter((decision) => decision.regimeId === regimeId && decision.entityIds.includes(entityId))
    .toSorted((a, b) => toEpochMs(a.decidedAt) - toEpochMs(b.decidedAt))
    .at(-1);
}

type Part = Pick<RecurringFact, 'value' | 'bound'> | null;

function sum(path: IncidentFactPath, numbers: readonly number[]): number {
  if (DISTINCT.has(path)) return Math.max(...numbers);
  const total = numbers.reduce((a, b) => a + b, 0);
  const definition: IncidentFactDefinition = INCIDENT_FACTS[path];
  return definition.unit === 'percent' ? Math.min(total, 100) : total;
}

/**
 * One fact across the occurrences: yes when any says yes; amounts added
 * (percentages capped at 100); Member States the most any saw; every choice
 * seen. Where an occurrence is unknown, a total is a lower bound.
 */
function combine(
  path: IncidentFactPath,
  parts: readonly Part[],
): Omit<RecurringFact, 'path' | 'entityId'> | null {
  const unknown = parts.some((part) => part?.value === null || part === null);
  const lower = unknown || parts.some((part) => part?.bound === 'at_least');
  const known = parts.flatMap((part) => (part && part.value !== null ? [part.value] : []));
  if (known.length === 0) return null;
  if (typeof known[0] === 'boolean') {
    if (known.includes(true)) return { value: true, bound: 'exact' };
    return unknown ? null : { value: false, bound: 'exact' };
  }
  if (typeof known[0] === 'number') {
    const distinct = DISTINCT.has(path) && parts.length > 1;
    return {
      value: sum(
        path,
        known.filter((value) => typeof value === 'number'),
      ),
      bound: lower || distinct ? 'at_least' : 'exact',
    };
  }
  const choices = [
    ...new Set(
      known.flatMap((value): readonly string[] =>
        typeof value === 'object' ? value : [String(value)],
      ),
    ),
  ];
  return { value: choices, bound: unknown ? 'at_least' : 'exact' };
}

function combined(
  paths: readonly IncidentFactPath[],
  entity: Entity,
  sets: readonly (readonly RecurringFact[])[],
): RecurringFact[] {
  return paths.flatMap((path) => {
    const entityId = INCIDENT_FACTS[path].scope === 'entity' ? entity.id : null;
    const parts = sets.map(
      (facts) => facts.find((fact) => fact.path === path && fact.entityId === entityId) ?? null,
    );
    const result = combine(path, parts);
    return result ? [{ path, entityId, ...result }] : [];
  });
}

/** The earliest an occurrence may be and still count with one at `now`. */
export function recurringWindowStart(
  rule: NonNullable<Regime['trigger']['recurring']>,
  now: string,
): string {
  return addMonths(now, -rule.window_months, 'UTC').at;
}

/**
 * Recurring incidents (DORA RTS 2024/1772 Art. 8(2), ADR-54): incidents not
 * major alone count as one major incident when at least two, within six
 * months, share the apparent root cause and together meet the criteria.
 * Each earlier incident brings the facts its not-major decision rested on.
 * Pure; an assessment for a person to decide on, never a decision.
 */
export function assessRecurring(input: RecurringInput): RecurringAssessment | null {
  const { regime, current } = input;
  const rule = regime.trigger.recurring;
  const checklist = regime.trigger.checklist;
  if (!rule || !checklist) return null;
  const windowStart = recurringWindowStart(rule, input.now);
  const recorded = current.facts.find((fact) => fact.path === ROOT_CAUSE_FACT)?.value;
  const rootCause = typeof recorded === 'string' ? recorded : null;
  const base = { regimeId: regime.id, outcome: rule.outcome, windowStart };
  if (rootCause === null) return { ...base, rootCause, entities: [] };
  const notifiable = new Set(
    regime.trigger.outcomes.filter((outcome) => outcome.notifiable).map(({ id }) => id),
  );
  // Entity facts come from the profile and do not add up across incidents.
  const paths = [...new Set(checklist.tests.flatMap((test) => predicateFacts(test.when)))].filter(
    isIncidentFactPath,
  );
  const from = toEpochMs(windowStart);
  const until = toEpochMs(input.now);
  const candidates = input.others.filter(
    (other) =>
      other.issueKey !== current.issueKey &&
      other.rootCause !== null &&
      sameRootCause(other.rootCause, rootCause) &&
      toEpochMs(other.awarenessAt) >= from &&
      toEpochMs(other.awarenessAt) <= until,
  );

  const entities = input.entities.map((entity): RecurringEntity => {
    const entityId = entity.id;
    if (rule.not_for && evaluatePredicate(rule.not_for, entityFacts(entity)) === true)
      return { entityId, status: 'excluded' };
    if (toEpochMs(current.awarenessAt) < from) return { entityId, status: 'out_of_window' };
    const own = latestOn(current.decisions, regime.id, entityId);
    if (own && notifiable.has(own.outcome)) return { entityId, status: 'major_alone' };
    const matched = candidates.flatMap((other) => {
      const decision = latestOn(other.decisions, regime.id, entityId);
      return decision && !notifiable.has(decision.outcome)
        ? [{ other, facts: decision.basis?.facts ?? [] }]
        : [];
    });
    const occurrences = [
      ...matched.map(({ other }) => ({ issueKey: other.issueKey, awarenessAt: other.awarenessAt })),
      { issueKey: current.issueKey, awarenessAt: current.awarenessAt },
    ].toSorted((a, b) => toEpochMs(a.awarenessAt) - toEpochMs(b.awarenessAt));
    if (occurrences.length < rule.min_occurrences)
      return { entityId, status: 'too_few', occurrences };
    const facts = combined(paths, entity, [current.facts, ...matched.map((match) => match.facts)]);
    const values: FactValues = Object.fromEntries(facts.map((fact) => [fact.path, fact.value]));
    const lowerBounds = new Set(
      facts.filter((fact) => fact.bound === 'at_least').map((fact) => fact.path as FactPath),
    );
    const assessment = assess(checklist, {
      entity: entityFacts(entity),
      facts: values,
      lowerBounds,
    });
    return { entityId, status: 'assessed', occurrences, facts, assessment };
  });
  return { ...base, rootCause, entities };
}
