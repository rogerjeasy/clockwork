import { z } from 'zod';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { boardSchema } from './board';
import { idempotencyKeySchema, obligationKeySchema, reasonSchema } from './mutations';

/** The Clock Board for the incident the panel is rendered on. */
export const getBoard = defineContract({
  version: 'v1',
  area: 'clocks',
  action: 'getBoard',
  input: z.strictObject({}),
  output: boardSchema,
});

// Pause and extend name the due time the caller saw. If it changed since (a
// decision, another extension), the request is refused rather than applied to
// a deadline the person never looked at.

/** Pauses a clock the rule marks pausable; returns the new board. */
export const pauseClock = defineContract({
  version: 'v1',
  area: 'clocks',
  action: 'pause',
  input: z.strictObject({
    obligationKey: obligationKeySchema,
    expectedDueAt: utcInstantSchema,
    reason: reasonSchema,
    /**
     * The law-enforcement statement the pause rests on (45 CFR 164.412,
     * ADR-41): an oral one ends by itself after the rule's limit; a written
     * one at `until`, the end of the period it states, which it requires.
     */
    statement: z.enum(['oral', 'written']).optional(),
    until: utcInstantSchema.optional(),
    /** Pause every running notice of the same regime and entity with it. */
    together: z.boolean().optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});

/** Resumes a paused clock; returns the new board. */
export const resumeClock = defineContract({
  version: 'v1',
  area: 'clocks',
  action: 'resume',
  input: z.strictObject({
    obligationKey: obligationKeySchema,
    /** Resume every paused notice of the same regime and entity with it (ADR-41). */
    together: z.boolean().optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});

/** Records a granted extension with who granted it and why; returns the new board. */
export const extendClock = defineContract({
  version: 'v1',
  area: 'clocks',
  action: 'extend',
  input: z.strictObject({
    obligationKey: obligationKeySchema,
    expectedDueAt: utcInstantSchema,
    newDueAt: utcInstantSchema,
    grantedBy: z.string().trim().min(1).max(200),
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});
