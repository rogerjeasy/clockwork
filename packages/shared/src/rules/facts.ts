import { z } from 'zod';

/**
 * Every fact a rule may reference, with its type (ARCHITECTURE.md §7.2). Rules
 * that name anything else fail validation at load. Incident facts from the
 * Context Resolver join this list with F2 and F3.
 */
export const FACTS = {
  'entity.sectorTags': 'string[]',
  'entity.jurisdictions': 'string[]',
  'entity.country': 'string',
} as const;

export type FactPath = keyof typeof FACTS;

export const factPathSchema = z.enum(Object.keys(FACTS) as [FactPath, ...FactPath[]]);
