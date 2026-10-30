import { z } from 'zod';
import { factPathSchema, factType, type FactPath } from './facts';

/**
 * A test on one fact: set membership for lists and strings, equality for
 * scalars, and comparison for numbers. `gt` and `lt` are strict, as the
 * regulations' "higher than" and "longer than" read; `gte` and `lte`
 * include the bound, as "two or more" reads.
 */
export type Condition =
  | { readonly fact: FactPath; readonly op: 'anyOf' | 'noneOf'; readonly value: readonly string[] }
  | { readonly fact: FactPath; readonly op: 'eq'; readonly value: string | boolean }
  | { readonly fact: FactPath; readonly op: 'gt' | 'gte' | 'lt' | 'lte'; readonly value: number };

/** A boolean expression over facts, used for applicability and relief exclusions. */
export type Predicate =
  | Condition
  | { readonly all: readonly Predicate[] }
  | { readonly any: readonly Predicate[] }
  | { readonly not: Predicate };

const COMPARISONS = ['gt', 'gte', 'lt', 'lte'] as const;

const conditionSchema = z
  .discriminatedUnion('op', [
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
    z.strictObject({
      fact: factPathSchema,
      op: z.enum(COMPARISONS),
      value: z.number(),
    }),
  ])
  .superRefine((condition, ctx) => {
    // A threshold on the wrong kind of fact would never match; refuse it at load.
    const number = factType(condition.fact) === 'number';
    const comparison = (COMPARISONS as readonly string[]).includes(condition.op);
    if (comparison && !number) {
      ctx.addIssue({
        code: 'custom',
        message: `${condition.fact} is not a number, so it cannot be compared with ${condition.op}`,
      });
    }
    if (!comparison && number) {
      ctx.addIssue({
        code: 'custom',
        message: `${condition.fact} is a number, so it cannot be tested with ${condition.op}`,
      });
    }
    if (condition.op === 'eq') {
      const boolean = factType(condition.fact) === 'boolean';
      if (boolean && typeof condition.value !== 'boolean') {
        ctx.addIssue({
          code: 'custom',
          message: `${condition.fact} is a yes/no fact, so it cannot equal ${JSON.stringify(condition.value)}`,
        });
      }
      if (!boolean && typeof condition.value === 'boolean') {
        ctx.addIssue({
          code: 'custom',
          message: `${condition.fact} is not a yes/no fact, so it cannot equal ${String(condition.value)}`,
        });
      }
    }
  });

export const predicateSchema: z.ZodType<Predicate> = z.lazy(() =>
  z.union([
    conditionSchema,
    z.strictObject({ all: z.array(predicateSchema).min(1) }),
    z.strictObject({ any: z.array(predicateSchema).min(1) }),
    z.strictObject({ not: predicateSchema }),
  ]),
);
