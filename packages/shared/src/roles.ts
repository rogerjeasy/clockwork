import { z } from 'zod';
import { ROLE_LABELS, type Role } from './schemas';

// Role mapping (F1.1 P3, ADR-10): which Jira groups and project roles hold each
// Clockwork role. Stored data, read by the backend's access check and shown on
// the admin page's Roles page.

/** The roles that grant something (P4); Executive and Auditor joined with F7, for the evidence. */
export const MAPPABLE_ROLES = [
  'compliance',
  'legal',
  'dpo',
  'account',
  'executive',
  'auditor',
] as const satisfies readonly Role[];
export type MappableRole = (typeof MAPPABLE_ROLES)[number];

/**
 * The roles project admins act for while a role has nothing mapped (design D6,
 * P3). The Account Owner has no stand-in: contract notices wait for a mapping.
 */
export const BOOTSTRAP_ROLES = ['compliance', 'legal', 'dpo'] as const satisfies readonly Role[];

/** At most this many groups and project roles per Clockwork role. */
export const MAX_PRINCIPALS = 10;

const name = z.string().min(1).max(255);

/** A Jira group (site-wide) or a project role (held per project) that grants a Clockwork role. */
export const principalSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('group'), groupId: z.string().min(1).max(128), name }),
  z.strictObject({ kind: z.literal('project_role'), roleId: z.int().positive(), name }),
]);
export type Principal = z.infer<typeof principalSchema>;

/** Identifies a principal regardless of its display name, which Jira lets admins change. */
export function principalId(principal: Principal): string {
  return principal.kind === 'group'
    ? `group:${principal.groupId}`
    : `role:${String(principal.roleId)}`;
}

function describePrincipal(principal: Principal): string {
  return principal.kind === 'group'
    ? `group "${principal.groupId}"`
    : `project role ${String(principal.roleId)}`;
}

export const roleMappingSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    roles: z.partialRecord(z.enum(MAPPABLE_ROLES), z.array(principalSchema).max(MAX_PRINCIPALS)),
  })
  .superRefine((mapping, ctx) => {
    for (const role of MAPPABLE_ROLES) {
      const seen = new Set<string>();
      for (const principal of mapping.roles[role] ?? []) {
        const id = principalId(principal);
        if (seen.has(id)) {
          ctx.addIssue({
            code: 'custom',
            message: `${ROLE_LABELS[role]} names ${describePrincipal(principal)} twice`,
          });
        }
        seen.add(id);
      }
    }
  });
export type RoleMapping = z.output<typeof roleMappingSchema>;

/** Validates an unknown value as a role mapping. */
export function parseRoleMapping(input: unknown): z.ZodSafeParseResult<RoleMapping> {
  return roleMappingSchema.safeParse(input);
}
