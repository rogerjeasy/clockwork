import { z } from 'zod';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { boardSchema } from './board';
import { idempotencyKeySchema } from './mutations';

/** Adds an obligation the rule library does not cover (the `manual` regime). */
export const addManualObligation = defineContract({
  version: 'v1',
  area: 'obligations',
  action: 'addManual',
  input: z.strictObject({
    label: z.string().trim().min(1).max(200),
    counterpart: z.string().trim().min(1).max(200),
    dueAt: utcInstantSchema,
    ownerAccountId: z.string().min(1).max(128).nullable(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});
