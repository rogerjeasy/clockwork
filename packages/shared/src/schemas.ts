import { z } from 'zod';
import { isIsoDate, isUtcInstant, isValidZone } from './time';

/** A Jira issue key such as `INC-412`. */
export const issueKeySchema = z
  .string()
  .max(255)
  .regex(/^[A-Z][A-Z0-9_]+-[1-9][0-9]*$/, 'Must be a Jira issue key such as INC-412');

/** An ISO-8601 instant in UTC (`Z` suffix) that names a real calendar date. */
export const utcInstantSchema = z.iso
  .datetime()
  .refine(isUtcInstant, 'Must be a real ISO-8601 instant in UTC');

/** Clockwork roles, mapped to Jira project roles or groups (DESIGN.md §4). */
export const roleSchema = z.enum(['compliance', 'legal', 'dpo', 'executive', 'account', 'auditor']);
export type Role = z.infer<typeof roleSchema>;

/** How each role is named to people, on every surface and in comments. */
export const ROLE_LABELS = {
  compliance: 'Compliance Owner',
  legal: 'Legal Approver',
  dpo: 'DPO',
  executive: 'Executive',
  account: 'Account Owner',
  auditor: 'Auditor',
} as const satisfies Record<Role, string>;

/** A `yyyy-MM-dd` calendar date that exists. */
export const isoDateSchema = z.string().refine(isIsoDate, 'Must be a real yyyy-MM-dd date');

/** An IANA time-zone name. */
export const zoneSchema = z
  .string()
  .refine(isValidZone, 'Must be an IANA time zone such as Europe/Dublin');
