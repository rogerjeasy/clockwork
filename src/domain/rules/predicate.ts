import {
  INCIDENT_FACTS,
  type Condition,
  type Entity,
  type FactPath,
  type IncidentFactDefinition,
  type Predicate,
} from '@clockwork/shared/rules';

/** Known fact values. A path that is absent is unknown, not false. */
export type FactValues = Partial<Record<FactPath, string | boolean | number | readonly string[]>>;

const NONE: ReadonlySet<FactPath> = new Set();

// "Suspected" and its kin, as path|choice: a test that does not name one stays open.
const UNCERTAIN: ReadonlySet<string> = new Set(
  Object.entries(INCIDENT_FACTS).flatMap(([path, fact]: [string, IncidentFactDefinition]) =>
    (fact.options ?? []).filter((option) => option.uncertain).map(({ id }) => `${path}|${id}`),
  ),
);

function isUncertain(path: FactPath, value: string): boolean {
  return UNCERTAIN.has(`${path}|${value}`);
}

/** True, false, or null when a fact it needs is unknown. */
export type Truth = boolean | null;

/** The facts an entity contributes to rule evaluation. */
export function entityFacts(entity: Entity): FactValues {
  return {
    'entity.sectorTags': entity.sectorTags,
    'entity.jurisdictions': entity.jurisdictions,
    'entity.country': entity.country,
    ...(entity.annualTurnoverEur !== undefined && {
      'entity.annualTurnoverEur': entity.annualTurnoverEur,
    }),
  };
}

function holds(
  condition: Condition,
  value: string | boolean | number | readonly string[],
): boolean {
  if (typeof value === 'number') return compares(condition, value);
  const values = Array.isArray(value) ? value : [value];
  switch (condition.op) {
    case 'anyOf':
      return values.some((item) => condition.value.includes(String(item)));
    case 'noneOf':
      return !values.some((item) => condition.value.includes(String(item)));
    case 'eq':
      return values.includes(condition.value);
    default:
      // Validation refuses a comparison on anything but a number fact.
      return false;
  }
}

function compares(condition: Condition, value: number): boolean {
  switch (condition.op) {
    case 'gt':
      return value > condition.value;
    case 'gte':
      return value >= condition.value;
    case 'lt':
      return value < condition.value;
    case 'lte':
      return value <= condition.value;
    default:
      // Validation refuses membership and equality tests on a number fact.
      return false;
  }
}

/**
 * Evaluates a predicate in three-valued logic, so a rule that depends on an
 * unknown fact asks for it instead of quietly not applying (PRODUCT.md §4,
 * "Fail closed").
 */
export function evaluatePredicate(
  predicate: Predicate,
  facts: FactValues,
  /** Number facts known only as "at least" this much, such as a derived count (F2 D17). */
  lowerBounds: ReadonlySet<FactPath> = NONE,
): Truth {
  if ('all' in predicate) {
    const results = predicate.all.map((part) => evaluatePredicate(part, facts, lowerBounds));
    if (results.includes(false)) return false;
    return results.includes(null) ? null : true;
  }
  if ('any' in predicate) {
    const results = predicate.any.map((part) => evaluatePredicate(part, facts, lowerBounds));
    if (results.includes(true)) return true;
    return results.includes(null) ? null : false;
  }
  if ('not' in predicate) {
    const result = evaluatePredicate(predicate.not, facts, lowerBounds);
    return result === null ? null : !result;
  }
  const value = facts[predicate.fact];
  if (value === undefined) return null;
  const result = holds(predicate, value);
  if (!lowerBounds.has(predicate.fact) && !hasUnnamedUncertain(predicate, value)) return result;
  // The true value is this or more (a count, or choices seen so far), or
  // "suspected" stands for a choice not yet known: "more than" and "any of"
  // can only stay met once met, "less than" and "none of" only stay failed
  // once failed; anything else is open.
  const growsTrue = predicate.op !== 'lt' && predicate.op !== 'lte' && predicate.op !== 'noneOf';
  return result === growsTrue ? result : null;
}

// "Suspected" is not "no": a test that does not name an uncertain choice
// cannot decide on it.
function hasUnnamedUncertain(
  predicate: Condition,
  value: string | boolean | number | readonly string[],
): boolean {
  const values = Array.isArray(value) ? value : [value];
  return values.some(
    (item) =>
      typeof item === 'string' &&
      isUncertain(predicate.fact, item) &&
      !(Array.isArray(predicate.value) ? predicate.value.includes(item) : predicate.value === item),
  );
}
