import { z } from 'zod';
import { defineContract } from '../define';
import { setupViewSchema } from '../v2/settings';
import { idempotencyKeySchema } from './mutations';

// The Confluence Regulatory Record on the admin page (F7 C9).

/**
 * Makes the calling Jira admin an admin of the Regulatory Records space,
 * creating the space first when it does not exist yet (F7 C9).
 */
export const grantRecordAccess = defineContract({
  version: 'v1',
  area: 'record',
  action: 'grantAccess',
  input: z.strictObject({ idempotencyKey: idempotencyKeySchema }),
  output: setupViewSchema,
});
