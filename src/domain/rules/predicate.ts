import type { Condition, Entity, FactPath, Predicate } from '@clockwork/shared/rules';

/** Known fact values. A path that is absent is unknown, not false. */
export type FactValues = Partial<Record<FactPath, string | boolean | readonly string[]>>;

/** True, false, or null when a fact it needs is unknown. */
export type Truth = boolean | null;

/** The facts an entity contributes to rule evaluation. */
export function entityFacts(entity: Entity): FactValues {
  return {
    'entity.sectorTags': entity.sectorTags,
    'entity.jurisdictions': entity.jurisdictions,
    'entity.country': entity.country,
  };
}

function holds(condition: Condition, value: string | boolean | readonly string[]): boolean {
  const values = Array.isArray(value) ? value : [value];
  switch (condition.op) {
    case 'anyOf':
      return values.some((item) => condition.value.includes(String(item)));
    case 'noneOf':
      return !values.some((item) => condition.value.includes(String(item)));
    case 'eq':
      return values.includes(condition.value);
  }
}

/**
 * Evaluates a predicate in three-valued logic, so a rule that depends on an
 * unknown fact asks for it instead of quietly not applying (PRODUCT.md §4,
 * "Fail closed").
 */
export function evaluatePredicate(predicate: Predicate, facts: FactValues): Truth {
  if ('all' in predicate) {
    const results = predicate.all.map((part) => evaluatePredicate(part, facts));
    if (results.includes(false)) return false;
    return results.includes(null) ? null : true;
  }
  if ('any' in predicate) {
    const results = predicate.any.map((part) => evaluatePredicate(part, facts));
    if (results.includes(true)) return true;
    return results.includes(null) ? null : false;
  }
  if ('not' in predicate) {
    const result = evaluatePredicate(predicate.not, facts);
    return result === null ? null : !result;
  }
  const value = facts[predicate.fact];
  return value === undefined ? null : holds(predicate, value);
}
