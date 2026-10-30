import { z } from 'zod';
import { factPathSchema, type FactPath } from './facts';

/** A test on one fact: set membership for lists and strings, equality for scalars. */
export type Condition =
  | { readonly fact: FactPath; readonly op: 'anyOf' | 'noneOf'; readonly value: readonly string[] }
  | { readonly fact: FactPath; readonly op: 'eq'; readonly value: string | boolean };

/** A boolean expression over facts, used for applicability and relief exclusions. */
export type Predicate =
  | Condition
  | { readonly all: readonly Predicate[] }
  | { readonly any: readonly Predicate[] }
  | { readonly not: Predicate };

const conditionSchema = z.discriminatedUnion('op', [
  z.strictObject({
    fact: factPathSchema,
    op: z.enum(['anyOf', 'noneOf']),
    value: z.array(z.string().min(1)).min(1),
  }),
  z.strictObject({
    fact: factPathSchema,
    op: z.literal('eq'),
    value: z.union([z.string(), z.boolean()]),
  }),
]);

export const predicateSchema: z.ZodType<Predicate> = z.lazy(() =>
  z.union([
    conditionSchema,
    z.strictObject({ all: z.array(predicateSchema).min(1) }),
    z.strictObject({ any: z.array(predicateSchema).min(1) }),
    z.strictObject({ not: predicateSchema }),
  ]),
);
