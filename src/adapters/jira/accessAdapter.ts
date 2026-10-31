import { MAPPABLE_ROLES, type MappableRole, type Role, type RoleMapping } from '@clockwork/shared';
import { route, type Route } from '@forge/api';
import { z } from 'zod';
import {
  heldBy,
  inProjectRole,
  mappedProjectRoleIds,
  resolveRoles,
  siteRoles,
} from '../../domain/access/roles';
import { UpstreamUnavailable } from '../../platform/errors';
import type { AccessPort, ProjectAccess } from '../../ports/access';
import {
  ensureOk,
  readJson,
  requestWithRetry,
  type ResponseLike,
  type RetryOptions,
} from '../http';

// GET /rest/api/3/mypermissions answers for the calling user, so asUser() makes
// the check about that person and Jira's own permission model.
const permission = z.object({ havePermission: z.boolean() });
const bodySchema = z.object({
  permissions: z.object({
    ADMINISTER_PROJECTS: permission,
    ADMINISTER: permission,
    EDIT_ISSUES: permission,
  }),
});
const siteBodySchema = z.object({ permissions: z.object({ ADMINISTER: permission }) });
// GET /rest/api/3/myself?expand=groups: the caller's own groups, readable by anyone.
const myselfSchema = z.object({
  groups: z.object({ items: z.array(z.object({ groupId: z.string().min(1) })) }),
});
// GET /rest/api/3/project/{key}/role/{id}: a project role's members on one project.
const actorsSchema = z.object({
  actors: z.array(
    z.object({
      actorUser: z.object({ accountId: z.string().min(1) }).optional(),
      actorGroup: z.object({ groupId: z.string().min(1) }).optional(),
    }),
  ),
});
// GET /rest/api/3/user/permission/search and /rest/api/3/group/member list people;
// the app's accounts and deactivated people are never approvers.
const personSchema = z.object({
  accountId: z.string().min(1),
  accountType: z.string(),
  active: z.boolean(),
});
const holderSchema = z.array(personSchema);
const membersSchema = z.object({ values: z.array(personSchema) });
// More approvers than a comment would mention; the service caps the mentions.
const MAX_HOLDERS = '100';
const MAX_MEMBERS = '50';

interface Actors {
  readonly accountIds: string[];
  readonly groupIds: string[];
}

export interface JiraAccessAdapterDeps {
  /** `api.asUser().requestJira` in production. */
  readonly requestJira: (path: Route) => Promise<ResponseLike>;
  /**
   * `api.asApp().requestJira`: reading who is in a project role or group needs
   * Administer projects or Browse users, which a caller may lack (ARCHITECTURE §15).
   */
  readonly requestJiraAsApp: (path: Route) => Promise<ResponseLike>;
  /** The role mapping in force (F1.1 P3); null while nothing was ever mapped. */
  readonly mapping: () => Promise<RoleMapping | null>;
  readonly http: RetryOptions;
}

/**
 * Clockwork roles for the caller, from the role mapping (F1.1 P3): a mapped
 * role through its groups and project roles; a role nothing is mapped to, for
 * Compliance, Legal and DPO, through Administer projects (design D6).
 */
export function createJiraAccessAdapter(deps: JiraAccessAdapterDeps): AccessPort {
  async function read<T>(
    request: (path: Route) => Promise<ResponseLike>,
    path: Route,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const response = await requestWithRetry(() => request(path), deps.http);
    ensureOk(response);
    const body = schema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data;
  }

  async function isJiraAdmin(): Promise<boolean> {
    const body = await read(
      deps.requestJira,
      route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
      siteBodySchema,
    );
    return body.permissions.ADMINISTER.havePermission;
  }

  async function myGroups(): Promise<string[]> {
    const body = await read(
      deps.requestJira,
      route`/rest/api/3/myself?expand=groups`,
      myselfSchema,
    );
    return body.groups.items.map((group) => group.groupId);
  }

  async function actorsOf(projectKey: string, roleId: number): Promise<Actors> {
    const path = route`/rest/api/3/project/${projectKey}/role/${String(roleId)}`;
    const response = await requestWithRetry(() => deps.requestJiraAsApp(path), deps.http);
    // A role deleted since it was mapped, or not used by this project, has nobody.
    if (response.status === 404) return { accountIds: [], groupIds: [] };
    ensureOk(response);
    const body = actorsSchema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return {
      accountIds: body.data.actors.flatMap((a) => (a.actorUser ? [a.actorUser.accountId] : [])),
      groupIds: body.data.actors.flatMap((a) => (a.actorGroup ? [a.actorGroup.groupId] : [])),
    };
  }

  async function members(groupId: string): Promise<string[]> {
    const path = route`/rest/api/3/group/member?groupId=${groupId}&includeInactiveUsers=false&maxResults=${MAX_MEMBERS}`;
    const response = await requestWithRetry(() => deps.requestJiraAsApp(path), deps.http);
    // A group deleted since it was mapped has nobody; the Roles page flags it.
    if (response.status === 404) return [];
    ensureOk(response);
    const body = membersSchema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    return body.data.values.filter(isPerson).map((person) => person.accountId);
  }

  async function projectAdmins(projectKey: string): Promise<string[]> {
    const body = await read(
      deps.requestJira,
      route`/rest/api/3/user/permission/search?permissions=ADMINISTER_PROJECTS&projectKey=${projectKey}&maxResults=${MAX_HOLDERS}`,
      holderSchema,
    );
    return body.filter(isPerson).map((person) => person.accountId);
  }

  async function holdersOf(projectKey: string, role: Role, mapping: RoleMapping | null) {
    if (!isMappable(role)) return [];
    const holding = heldBy(mapping, role);
    if (holding.kind === 'nobody') return [];
    if (holding.kind === 'project_admins') return projectAdmins(projectKey);
    const found = await Promise.all(
      holding.principals.map(async (principal) => {
        if (principal.kind === 'group') return members(principal.groupId);
        const actors = await actorsOf(projectKey, principal.roleId);
        const viaGroups = await Promise.all(actors.groupIds.map(members));
        return [...actors.accountIds, ...viaGroups.flat()];
      }),
    );
    return found.flat();
  }

  return {
    async forProject({ accountId, projectKey }): Promise<ProjectAccess> {
      const mapping = await deps.mapping();
      const roleIds = mappedProjectRoleIds(mapping);
      // Groups matter to group grants and to project roles that name a group.
      const needsGroups = roleIds.length > 0 || hasGroups(mapping);
      const [body, groupIds] = await Promise.all([
        read(
          deps.requestJira,
          route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER_PROJECTS,ADMINISTER,EDIT_ISSUES`,
          bodySchema,
        ),
        needsGroups ? myGroups() : Promise.resolve([]),
      ]);
      const actors = await Promise.all(roleIds.map((id) => actorsOf(projectKey, id)));
      const projectRoleIds = roleIds.filter((_, index) => {
        const of = actors[index];
        return of !== undefined && inProjectRole(of, accountId, groupIds);
      });
      const {
        ADMINISTER_PROJECTS: project,
        ADMINISTER: jira,
        EDIT_ISSUES: edit,
      } = body.permissions;
      const held = resolveRoles(mapping, {
        groupIds,
        projectRoleIds,
        projectAdmin: project.havePermission,
      });
      const source =
        held.length === 0
          ? 'none'
          : held.some((role) => role.via === 'project_admin')
            ? 'project_admin'
            : 'mapped';
      return {
        roles: held.map((role) => role.role),
        source,
        jiraAdmin: jira.havePermission,
        canEditIssues: edit.havePermission,
      };
    },

    async forSite() {
      const mapping = await deps.mapping();
      const [jiraAdmin, groupIds] = await Promise.all([
        isJiraAdmin(),
        hasGroups(mapping) ? myGroups() : Promise.resolve([]),
      ]);
      return { roles: siteRoles(mapping, groupIds), jiraAdmin };
    },

    jiraAdmin: () => isJiraAdmin(),

    async holders({ projectKey, roles }) {
      const mapping = await deps.mapping();
      const found = await Promise.all(roles.map((role) => holdersOf(projectKey, role, mapping)));
      return [...new Set(found.flat())];
    },
  };
}

function isMappable(role: Role): role is MappableRole {
  return (MAPPABLE_ROLES as readonly Role[]).includes(role);
}

function isPerson(person: z.infer<typeof personSchema>): boolean {
  return person.active && person.accountType === 'atlassian';
}

/** Whether any role is mapped to a group, so the caller's groups are worth reading. */
function hasGroups(mapping: RoleMapping | null): boolean {
  return Object.values(mapping?.roles ?? {}).some((principals) =>
    principals.some((principal) => principal.kind === 'group'),
  );
}
