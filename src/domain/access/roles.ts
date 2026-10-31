import {
  BOOTSTRAP_ROLES,
  MAPPABLE_ROLES,
  type MappableRole,
  type Principal,
  type Role,
  type RoleMapping,
} from '@clockwork/shared';

// Who holds which Clockwork role (F1.1 P3, ADR-10). Pure: the access adapter
// reads the caller's groups and project roles from Jira and passes them in.

/** What Jira says about the caller, read for one project. */
export interface Membership {
  readonly groupIds: readonly string[];
  /** The mapped project roles the caller holds on this project. */
  readonly projectRoleIds: readonly number[];
  /** Jira's Administer projects permission, which stands in for unmapped roles. */
  readonly projectAdmin: boolean;
}

export interface HeldRole {
  readonly role: Role;
  readonly via: 'mapping' | 'project_admin';
}

const principalsOf = (mapping: RoleMapping | null, role: MappableRole): readonly Principal[] =>
  mapping?.roles[role] ?? [];

const isBootstrap = (role: MappableRole) => (BOOTSTRAP_ROLES as readonly Role[]).includes(role);

/**
 * The roles the caller holds on a project. A mapped role is held through one
 * of its groups or project roles; a role with nothing mapped falls to project
 * admins, for Compliance, Legal and DPO only, so mapping one role never locks
 * a team out of the others.
 */
export function resolveRoles(mapping: RoleMapping | null, membership: Membership): HeldRole[] {
  return MAPPABLE_ROLES.flatMap((role): HeldRole[] => {
    const principals = principalsOf(mapping, role);
    if (principals.length === 0) {
      return membership.projectAdmin && isBootstrap(role) ? [{ role, via: 'project_admin' }] : [];
    }
    const held = principals.some((principal) =>
      principal.kind === 'group'
        ? membership.groupIds.includes(principal.groupId)
        : membership.projectRoleIds.includes(principal.roleId),
    );
    return held ? [{ role, via: 'mapping' }] : [];
  });
}

/**
 * The roles the caller holds across the site, for site-wide settings such as
 * the Entity Profile (P2). Only groups count: a project role grants a role on
 * one project, and the bootstrap is project-scoped too.
 */
export function siteRoles(mapping: RoleMapping | null, groupIds: readonly string[]): Role[] {
  return MAPPABLE_ROLES.filter((role) =>
    principalsOf(mapping, role).some(
      (principal) => principal.kind === 'group' && groupIds.includes(principal.groupId),
    ),
  );
}

/** The project roles the mapping names, each once: the only ones worth reading from Jira. */
export function mappedProjectRoleIds(mapping: RoleMapping | null): number[] {
  const ids = MAPPABLE_ROLES.flatMap((role) =>
    principalsOf(mapping, role).flatMap((p) => (p.kind === 'project_role' ? [p.roleId] : [])),
  );
  return [...new Set(ids)];
}

/** Whether the caller is in a project role, as a user actor or through a group actor. */
export function inProjectRole(
  actors: { readonly accountIds: readonly string[]; readonly groupIds: readonly string[] },
  accountId: string,
  groupIds: readonly string[],
): boolean {
  return (
    actors.accountIds.includes(accountId) || actors.groupIds.some((id) => groupIds.includes(id))
  );
}

/** How a role is held today, as the Roles page and the approval request read it. */
export type Holding =
  | { readonly kind: 'mapped'; readonly principals: readonly Principal[] }
  | { readonly kind: 'project_admins' }
  | { readonly kind: 'nobody' };

/** How a role is held: its mapping, else project admins for the bootstrap roles, else nobody. */
export function heldBy(mapping: RoleMapping | null, role: MappableRole): Holding {
  const principals = principalsOf(mapping, role);
  if (principals.length > 0) return { kind: 'mapped', principals };
  return isBootstrap(role) ? { kind: 'project_admins' } : { kind: 'nobody' };
}
