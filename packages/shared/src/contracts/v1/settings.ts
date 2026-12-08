import { z } from 'zod';
import { isoDateSchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';

// Site-wide settings (F1.1): the Setup and Roles pages in Jira settings, and the
// Entity profile page beside the Obligations wall. Tolerant objects, closed
// enums (docs/standards/api.md).

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);
/** Account ids with display names, for "changed by". */
export const peopleSchema = z.array(z.object({ accountId: id, displayName: text })).max(500);

/** Who changed a setting last and when; null before anyone saved it through Clockwork. */
export const changedSchema = z
  .object({ version: z.int().nonnegative(), at: utcInstantSchema, by: id.nullable() })
  .nullable();

/** What the profile makes Clockwork do for one entity, and what it lacks (P10). */
export const entityReadinessSchema = z.object({
  entityId: id,
  applies: z.array(id).max(50),
  upcoming: z
    .array(
      z.object({
        regimeId: id,
        effectiveFrom: isoDateSchema,
        /** Awaiting its rule-making (ADR-41): `effectiveFrom` is the enactment, not a start date. Added after v1 shipped. */
        pending: z.boolean().optional(),
      }),
    )
    .max(50),
  regulators: z
    .array(z.object({ key: id, regimeIds: z.array(id).max(50), set: z.boolean() }))
    .max(50),
  missing: z.array(id).max(50),
});
export type EntityReadinessView = z.infer<typeof entityReadinessSchema>;

/** A built-in regime, as the setup and the editor name it. */
export const regimeSummarySchema = z.object({
  id,
  name: text,
  shortName: text,
  version: id,
  jurisdiction: id,
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  /** Awaiting its rule-making (ADR-41): `effectiveFrom` is the enactment, not a start date. Added after v1 shipped. */
  pending: z.boolean().optional(),
});

export const searchPrincipals = defineContract({
  version: 'v1',
  area: 'roles',
  action: 'searchPrincipals',
  input: z.strictObject({ query: z.string().trim().max(100) }),
  output: z.object({
    groups: z.array(z.object({ groupId: id, name: text })).max(50),
    projectRoles: z
      .array(
        z.object({ roleId: z.int().positive(), name: text, description: z.string().max(1000) }),
      )
      .max(200),
  }),
});

// —— Entity profile (global page) ——

// The profile's view, review, save and history are in `v2/profile.ts`: the
// view returns the stored profile, whose calendar is a closed enum that grew
// (ADR-47), and the review and history name a closed list of entity fields
// that grew (ADR-43). A new value in an output enum breaks an older reader.
