import { z } from 'zod';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';

/**
 * Where the awareness instant came from. Starts as the incident's Created time.
 * Adding a value (the awareness custom field) breaks readers that do not know it,
 * so it ships as a new contract version (docs/standards/api.md).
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
