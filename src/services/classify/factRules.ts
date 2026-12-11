import type { InputOf } from '@clockwork/shared';
import { INCIDENT_FACTS, type EntityProfile, type IncidentFactPath } from '@clockwork/shared/rules';
import type { FactEntry, FactValue } from '../../domain/classify/facts';
import { ValidationError } from '../../platform/errors';

type Input = InputOf<'v1.facts.record'>;

const WRONG_TYPE = 'This value does not fit the fact. Reopen it and try again.';

/** Whether a value fits its fact's type and choices (F2 D1). */
export function valueFits(path: IncidentFactPath, value: FactValue): boolean {
  const fact = INCIDENT_FACTS[path];
  const choices = new Set<string>('options' in fact ? fact.options.map((option) => option.id) : []);
  return fact.type === 'boolean'
    ? typeof value === 'boolean'
    : fact.type === 'number'
      ? typeof value === 'number' && (!('unit' in fact) || fact.unit !== 'percent' || value <= 100)
      : fact.type === 'text'
        ? typeof value === 'string' &&
          ('freeText' in fact ? value.trim() !== '' : choices.has(value))
        : // A set is the one object a fact value can be; Array.isArray would widen it to any[].
          typeof value === 'object' &&
          new Set(value).size === value.length &&
          value.every((choice) => choices.has(choice));
}

/**
 * Why a fact cannot be about this entity, or null when its scope fits: an
 * entity fact names an entity of the profile, an incident fact none.
 */
export function scopeProblem(
  path: IncidentFactPath,
  entityId: string | null,
  profile: EntityProfile,
): string | null {
  if (INCIDENT_FACTS[path].scope === 'entity') {
    if (entityId === null) return 'Say which legal entity this fact is about.';
    return profile.entities.some((entity) => entity.id === entityId)
      ? null
      : 'This legal entity is not in the entity profile.';
  }
  return entityId === null ? null : 'This fact is about the incident as a whole, not one entity.';
}

/**
 * Validates a fact entry against the vocabulary and the profile: its scope
 * and its value. Returns the entry to record.
 */
export function validateFact(input: Input, profile: EntityProfile): FactEntry {
  const problem = scopeProblem(input.path, input.entityId, profile);
  if (problem !== null) throw new ValidationError(problem);
  const { entry } = input;
  if (entry.kind !== 'value') return entry;
  if (!valueFits(input.path, entry.value)) throw new ValidationError(WRONG_TYPE);
  // Written text is compared with other incidents' (ADR-54): stray spaces must not split them.
  return typeof entry.value === 'string' ? { kind: 'value', value: entry.value.trim() } : entry;
}
