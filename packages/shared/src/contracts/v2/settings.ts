import { z } from 'zod';
import { MAPPABLE_ROLES, MAX_PRINCIPALS, principalSchema } from '../../roles';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import {
  changedSchema,
  entityReadinessSchema,
  peopleSchema,
  regimeSummarySchema,
} from '../v1/settings';
import { idempotencyKeySchema } from '../v1/mutations';

// Setup and Roles on the admin page (F1.1). Version 2 since F7 made Executive
// and Auditor mappable: a new value in an output enum breaks an older reader
// (docs/standards/api.md). The admin page was v1's only caller and moved with
// it, so v1 is gone.

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);
const mappableRoleSchema = z.enum(MAPPABLE_ROLES);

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

/** Where the Confluence Regulatory Record stands on this site (F7 C9). */
export const recordSiteSchema = z.object({
  /** `not_created`: Clockwork can reach Confluence; the space comes with the first record or a request for access. */
  status: z.enum(['not_connected', 'not_created', 'ready']),
  space: z
    .object({
      key: id,
      url: z.url().max(2000).nullable(),
      /** False when Confluence manages its access: a space that was there already, or a private one. */
      managedAccess: z.boolean(),
      /** Groups mapped to an evidence role, which read the space. */
      readerGroups: z.int().nonnegative(),
    })
    .nullable(),
  /** An evidence role mapped to project roles only: Confluence cannot grant those. */
  projectRolesOnly: z.boolean(),
});
export type RecordSiteView = z.infer<typeof recordSiteSchema>;

/**
 * The site's readiness for incidents (F12): the Jira Service Management
 * projects with an Incident work type, where Clockwork's panel and clocks run.
 */
export const siteSchema = z.object({
  /** `unavailable`: Jira would not list projects just now; the rest of the page still works. */
  projects: z.enum(['read', 'unavailable']),
  incidentProjects: z.array(z.object({ key: id, name: text, id, issueTypeId: id })).max(50),
});
export type SiteView = z.infer<typeof siteSchema>;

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
  /** The Confluence record (F7.3). Added after v2 shipped. */
  record: recordSiteSchema.optional(),
  /** Where incidents live on this site (F12). Added after v2 shipped. */
  site: siteSchema.optional(),
});
export type SetupView = z.infer<typeof setupViewSchema>;

export const getSetup = defineContract({
  version: 'v2',
  area: 'setup',
  action: 'get',
  input: z.strictObject({}),
  output: setupViewSchema,
});

// —— Roles (admin page) ——

export const rolesViewSchema = z.object({
  roles: z.array(roleHoldingSchema).max(MAPPABLE_ROLES.length),
  changed: changedSchema,
  people: peopleSchema,
});
export type RolesView = z.infer<typeof rolesViewSchema>;

export const getRoles = defineContract({
  version: 'v2',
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
  version: 'v2',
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
