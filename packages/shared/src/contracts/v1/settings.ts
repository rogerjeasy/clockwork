import { z } from 'zod';
import { MAPPABLE_ROLES, MAX_PRINCIPALS, principalSchema } from '../../roles';
import { entityProfileSchema } from '../../rules/profile';
import { isoDateSchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema, reasonSchema } from './mutations';

// Site-wide settings (F1.1): the Setup and Roles pages in Jira settings, and the
// Entity profile page beside the Obligations wall. Tolerant objects, closed
// enums (docs/standards/api.md).

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);
const people = z.array(z.object({ accountId: id, displayName: text })).max(500);
const mappableRoleSchema = z.enum(MAPPABLE_ROLES);

/** Who changed a setting last and when; null before anyone saved it through Clockwork. */
const changedSchema = z
  .object({ version: z.int().nonnegative(), at: utcInstantSchema, by: id.nullable() })
  .nullable();

/** What the profile makes Clockwork do for one entity, and what it lacks (P10). */
export const entityReadinessSchema = z.object({
  entityId: id,
  applies: z.array(id).max(50),
  upcoming: z.array(z.object({ regimeId: id, effectiveFrom: isoDateSchema })).max(50),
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
});

/** How one role is held today (P3): its mapping, project admins standing in, or nobody. */
export const roleHoldingSchema = z.object({
  role: mappableRoleSchema,
  holding: z.enum(['mapped', 'project_admins', 'nobody']),
  /** The groups and project roles mapped, with their current names; `found` is false once Jira no longer has one. */
  principals: z
    .array(z.intersection(principalSchema, z.object({ found: z.boolean() })))
    .max(MAX_PRINCIPALS),
});

// —— Setup (admin page) ——

export const setupViewSchema = z.object({
  generatedAt: utcInstantSchema,
  profile: z.object({
    status: z.enum(['missing', 'incomplete', 'ready']),
    entities: z.array(z.object({ id, name: text })).max(50),
    readiness: z.array(entityReadinessSchema).max(50),
    changed: changedSchema,
  }),
  roles: z.array(
    roleHoldingSchema.omit({ principals: true }).extend({ mapped: z.int().nonnegative() }),
  ),
  catalogue: z
    .object({ services: z.int().nonnegative(), customers: z.int().nonnegative() })
    .nullable(),
  regimes: z.array(regimeSummarySchema).max(100),
});
export type SetupView = z.infer<typeof setupViewSchema>;

export const getSetup = defineContract({
  version: 'v1',
  area: 'setup',
  action: 'get',
  input: z.strictObject({}),
  output: setupViewSchema,
});

// —— Roles (admin page) ——

export const rolesViewSchema = z.object({
  roles: z.array(roleHoldingSchema).max(MAPPABLE_ROLES.length),
  changed: changedSchema,
  people,
});
export type RolesView = z.infer<typeof rolesViewSchema>;

export const getRoles = defineContract({
  version: 'v1',
  area: 'roles',
  action: 'get',
  input: z.strictObject({}),
  output: rolesViewSchema,
});

/** A principal as the Roles page sends it: the server looks its name up again. */
const principalRefSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('group'), groupId: z.string().min(1).max(128) }),
  z.strictObject({ kind: z.literal('project_role'), roleId: z.int().positive() }),
]);
export type PrincipalRef = z.infer<typeof principalRefSchema>;

export const saveRoles = defineContract({
  version: 'v1',
  area: 'roles',
  action: 'save',
  input: z.strictObject({
    roles: z.partialRecord(mappableRoleSchema, z.array(principalRefSchema).max(MAX_PRINCIPALS)),
    /** The version the page read; a save on top of someone else's is refused. */
    expectedVersion: z.int().nonnegative(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: rolesViewSchema,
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

/** The most legal entities a profile holds: every view of it lists them all. */
export const MAX_ENTITIES = 50;
const MAX_NAME = 200;
const MAX_LIST = 50;

/**
 * The profile as an editor sends it: the stored schema, within the sizes every
 * view of the profile carries, so a save can never store a profile the views
 * then fail to serve (docs/standards/api.md, step 3).
 */
const profileInputSchema = entityProfileSchema.superRefine((profile, ctx) => {
  const issue = (message: string) => {
    ctx.addIssue({ code: 'custom', message });
  };
  if (profile.name.length > MAX_NAME)
    issue(`The profile name is longer than ${String(MAX_NAME)} characters`);
  if (profile.entities.length > MAX_ENTITIES)
    issue(`A profile holds at most ${String(MAX_ENTITIES)} legal entities`);
  if (profile.closures.length > 500) issue('A profile holds at most 500 closures');
  for (const entity of profile.entities) {
    if (entity.name.length > MAX_NAME || entity.id.length > 64) {
      issue(`An entity name is longer than ${String(MAX_NAME)} characters`);
    }
    const lists = [entity.sectorTags, entity.jurisdictions, Object.keys(entity.regulators)];
    if (lists.some((list) => list.length > MAX_LIST)) issue(`${entity.name} lists too many values`);
    for (const regulator of Object.values(entity.regulators)) {
      if (regulator.name.length > MAX_NAME)
        issue(`A regulator name is longer than ${String(MAX_NAME)} characters`);
    }
  }
});

const profileEdit = {
  profile: profileInputSchema,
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
