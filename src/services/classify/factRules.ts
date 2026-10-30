import type { InputOf } from '@clockwork/shared';
import { INCIDENT_FACTS, type EntityProfile } from '@clockwork/shared/rules';
import type { FactEntry } from '../../domain/classify/facts';
import { ValidationError } from '../../platform/errors';

type Input = InputOf<'v1.facts.record'>;

const WRONG_TYPE = 'This value does not fit the fact. Reopen it and try again.';

/** Checks an entered value against its fact's type and choices (F2 D1). */
function checkValue(input: Input): void {
  if (input.entry.kind !== 'value') return;
  const fact = INCIDENT_FACTS[input.path];
  const { value } = input.entry;
  const choices = new Set<string>('options' in fact ? fact.options.map((option) => option.id) : []);
  const ok =
    fact.type === 'boolean'
      ? typeof value === 'boolean'
      : fact.type === 'number'
        ? typeof value === 'number' &&
          (!('unit' in fact) || fact.unit !== 'percent' || value <= 100)
        : fact.type === 'text'
          ? typeof value === 'string' && choices.has(value)
          : Array.isArray(value) &&
            new Set(value).size === value.length &&
            value.every((choice) => choices.has(choice));
  if (!ok) throw new ValidationError(WRONG_TYPE);
}

/**
 * Validates a fact entry against the vocabulary and the profile: its scope
 * (an entity fact names an entity of the profile, an incident fact none) and
 * its value. Returns the entry to record.
 */
export function validateFact(input: Input, profile: EntityProfile): FactEntry {
  const { scope } = INCIDENT_FACTS[input.path];
  if (scope === 'entity') {
    if (input.entityId === null)
      throw new ValidationError('Say which legal entity this fact is about.');
    if (!profile.entities.some((entity) => entity.id === input.entityId))
      throw new ValidationError('This legal entity is not in the entity profile.');
  } else if (input.entityId !== null) {
    throw new ValidationError('This fact is about the incident as a whole, not one entity.');
  }
  checkValue(input);
  return input.entry;
}
