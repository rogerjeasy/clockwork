import { z } from 'zod';
import { INCIDENT_FACTS } from './incidentFacts';

export { INCIDENT_FACTS };
export type { FactGroup, FactOption, FactScope, IncidentFactDefinition } from './incidentFacts';

/**
 * How a fact's value is typed: `boolean`; `number`; `text`, a single string
 * id; `text_set`, a set of string ids. Rules may compare numbers with
 * gt/gte/lt/lte, test membership on text and sets, and test equality on
 * booleans and text (ARCHITECTURE.md §7.2).
 */
export type FactType = 'boolean' | 'number' | 'text' | 'text_set';

export interface FactDefinition {
  readonly type: FactType;
}

/**
 * Every fact a rule may reference, with its type (ARCHITECTURE.md §7.2). Rules
 * that name anything else fail validation at load.
 */
export const FACTS = {
  'entity.sectorTags': { type: 'text_set' },
  'entity.jurisdictions': { type: 'text_set' },
  'entity.country': { type: 'text' },
  /** Last financial year's turnover: NIS2 IR 2024/2690 Art. 3(1)(a) compares losses with it. */
  'entity.annualTurnoverEur': { type: 'number' },
  ...INCIDENT_FACTS,
} as const satisfies Record<string, FactDefinition>;

export type FactPath = keyof typeof FACTS;

export const factPathSchema = z.enum(Object.keys(FACTS) as [FactPath, ...FactPath[]]);

/** A fact about an incident, as opposed to one about an entity in the profile. */
export type IncidentFactPath = keyof typeof INCIDENT_FACTS;

/** Whether a fact is an incident fact, which people may enter (F2 §7). */
export function isIncidentFactPath(path: string): path is IncidentFactPath {
  return Object.hasOwn(INCIDENT_FACTS, path);
}

/** The type of a fact in the vocabulary. */
export function factType(path: FactPath): FactType {
  return FACTS[path].type;
}
