import { z } from 'zod';
import { isUtcInstant } from './time';

/** A Jira issue key such as `INC-412`. */
export const issueKeySchema = z
  .string()
  .max(255)
  .regex(/^[A-Z][A-Z0-9_]+-[1-9][0-9]*$/, 'Must be a Jira issue key such as INC-412');

/** An ISO-8601 instant in UTC (`Z` suffix) that names a real calendar date. */
export const utcInstantSchema = z.iso
  .datetime()
  .refine(isUtcInstant, 'Must be a real ISO-8601 instant in UTC');
