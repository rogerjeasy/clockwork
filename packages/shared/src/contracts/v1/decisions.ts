import { z } from 'zod';
import { defineContract } from '../define';
import { boardSchema } from './board';
import { idempotencyKeySchema, reasonSchema } from './mutations';

/**
 * Records a classification, materiality or data-risk decision: the legal
 * anchor of most clocks. The decision time is the server's clock at recording,
 * never a client value, so an anchor cannot be backdated.
 */
export const recordDecision = defineContract({
  version: 'v1',
  area: 'decisions',
  action: 'record',
  input: z.strictObject({
    regimeId: z.string().min(1).max(64),
    outcome: z.string().min(1).max(64),
    entityIds: z.array(z.string().min(1).max(64)).min(1).max(20),
    rationale: reasonSchema,
    /**
     * The facts hash the person saw (F2 D10); a decision whose facts changed
     * since is refused, so it never rests on facts nobody reviewed.
     */
    factsHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});
