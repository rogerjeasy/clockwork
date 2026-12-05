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

const entityFieldSchema = z.enum([
  'name',
  'country',
  'zone',
  'calendar',
  'sectorTags',
  'jurisdictions',
  'regulators',
  'parentId',
  'annualTurnoverEur',
]);

/** One change between two versions of the profile (P7). */
export const profileChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('profile_named'), name: text }),
  z.object({ kind: z.literal('entity_added'), entityId: id, name: text }),
  z.object({ kind: z.literal('entity_removed'), entityId: id, name: text }),
  z.object({
    kind: z.literal('entity_changed'),
    entityId: id,
    name: text,
    fields: z.array(entityFieldSchema).max(20),
  }),
  z.object({ kind: z.literal('closures_changed') }),
]);
export type ProfileChangeView = z.infer<typeof profileChangeSchema>;

/** What an edit does to one obligation of an open incident (P7). */
export const obligationEffectSchema = z.object({
  issueKey: id,
  summary: z.string().max(1000),
  obligationKey: id,
  title: text,
  kind: z.enum(['added', 'removed', 'moved']),
  /** For a removal: it has a decision, draft or submission, whose evidence stays on the incident. */
  recorded: z.boolean(),
  from: utcInstantSchema.nullable(),
  to: utcInstantSchema.nullable(),
});
export type ObligationEffectView = z.infer<typeof obligationEffectSchema>;

const profileEdit = {
  profile: entityProfileSchema,
  /** The version the editor read: 0 for a profile not yet saved through Clockwork. */
  expectedVersion: z.int().nonnegative(),
};

export const reviewProfile = defineContract({
  version: 'v1',
  area: 'profile',
  action: 'review',
  input: z.strictObject(profileEdit),
  output: z.object({
    changes: z.array(profileChangeSchema).max(200),
    readiness: z.array(entityReadinessSchema).max(50),
    effects: z.array(obligationEffectSchema).max(200),
    /** More effects than are listed, or incidents beyond the ones one read covers. */
    truncated: z.boolean(),
    /** Removing an obligation that carries a record needs a reason (P7). */
    reasonRequired: z.boolean(),
  }),
});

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

export const profileHistory = defineContract({
  version: 'v1',
  area: 'profile',
  action: 'history',
  input: z.strictObject({}),
  output: z.object({
    entries: z
      .array(
        z.object({
          version: z.int().nonnegative(),
          at: utcInstantSchema,
          by: id.nullable(),
          reason: z.string().max(2000).nullable(),
          changes: z.array(profileChangeSchema).max(200),
        }),
      )
      .max(50),
    people,
  }),
});
