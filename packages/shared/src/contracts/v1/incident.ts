import { z } from 'zod';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';

/**
 * Where the awareness instant came from. Starts as the incident's Created time;
 * the awareness custom field adds `'field'` later as an additive change.
 */
export const awarenessSourceSchema = z.enum(['created']);

/** The incident header for the issue panel. The issue comes from the Forge context, never the payload. */
export const getIncidentSummary = defineContract({
  version: 'v1',
  area: 'incident',
  action: 'getSummary',
  input: z.strictObject({}),
  output: z.object({
    issueKey: issueKeySchema,
    awareness: z.object({ at: utcInstantSchema, source: awarenessSourceSchema }),
  }),
});

export type IncidentSummary = z.infer<typeof getIncidentSummary.output>;
