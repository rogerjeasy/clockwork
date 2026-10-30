import { z } from 'zod';
import { defineContract } from '../define';
import { boardSchema } from './board';
import { idempotencyKeySchema } from './mutations';

/** Loads the Northwind demo profile on an installation that has no profile yet (design D7). */
export const useDemoProfile = defineContract({
  version: 'v1',
  area: 'profile',
  action: 'useDemo',
  input: z.strictObject({ idempotencyKey: idempotencyKeySchema }),
  output: boardSchema,
});
