import { z } from 'zod';
import { entityProfileSchema } from '../../rules/profile';
import { isoDateSchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema, reasonSchema } from './mutations';

// Site-wide settings (F1.1): the Setup and Roles pages in Jira settings, and the
// Entity profile page beside the Obligations wall. Tolerant objects, closed
// enums (docs/standards/api.md).

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);
/** Account ids with display names, for "changed by". */
export const peopleSchema = z.array(z.object({ accountId: id, displayName: text })).max(500);
const people = peopleSchema;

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

export const profileViewSchema = z.object({
  /**
   * The stored document itself, validated as stored, so the editor saves back
   * exactly what it read and never drops a field it does not show.
   */
  profile: entityProfileSchema.nullable(),
  changed: changedSchema,
  readiness: z.array(entityReadinessSchema).max(50),
  regimes: z.array(regimeSummarySchema).max(100),
  /** Jira admins, and Compliance Owners granted through a group (P2). */
  canEdit: z.boolean(),
  people,
});
export type ProfileView = z.infer<typeof profileViewSchema>;

export const getProfile = defineContract({
  version: 'v1',
  area: 'profile',
  action: 'get',
  input: z.strictObject({}),
  output: profileViewSchema,
});

/** What a profile edit sends: the next profile and the version the editor read. */
export const profileEdit = {
  profile: entityProfileSchema,
  /** The version the editor read: 0 for a profile not yet saved through Clockwork. */
  expectedVersion: z.int().nonnegative(),
};

// The review and the history moved to v2 (`v2/profile.ts`) when the entity
// fields a change names grew: a new value in an output enum breaks an older reader.

export const saveProfile = defineContract({
  version: 'v1',
  area: 'profile',
  action: 'save',
  input: z.strictObject({
    ...profileEdit,
    reason: reasonSchema.nullable(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: profileViewSchema,
});
