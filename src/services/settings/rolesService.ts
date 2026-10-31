import {
  MAPPABLE_ROLES,
  parseRoleMapping,
  principalId,
  type InputOf,
  type OutputOf,
  type Principal,
  type PrincipalRef,
  type RoleMapping,
} from '@clockwork/shared';
import { heldBy } from '../../domain/access/roles';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { ValidationError } from '../../platform/errors';
import type { DirectoryPort } from '../../ports/directory';
import type { JiraPort } from '../../ports/jira';
import type { RoleMappingStorePort } from '../../ports/roleMapping';
import type { SettingVersion } from '../../ports/settings';
import { saveSetting } from './saveSetting';

type View = OutputOf<'v1.roles.get'>;

const NO_GROUP = 'One of the groups no longer exists in Jira. Remove it and save again.';
const NO_ROLE = 'One of the project roles no longer exists in Jira. Remove it and save again.';

export interface RolesServiceDeps {
  readonly mapping: RoleMappingStorePort;
  /** Read as the user, a Jira admin on the Roles page. */
  readonly directory: DirectoryPort;
  readonly jira: Pick<JiraPort, 'getUsers'>;
  readonly sha256: Hasher;
  readonly now: () => string;
}

export interface RolesService {
  get(): Promise<View>;
  save(accountId: string, input: InputOf<'v1.roles.save'>): Promise<View>;
  search(
    input: InputOf<'v1.roles.searchPrincipals'>,
  ): Promise<OutputOf<'v1.roles.searchPrincipals'>>;
}

/** The Roles page (F1.1 P3): who holds each Clockwork role, and mapping them to Jira's groups and project roles. */
export function createRolesService(deps: RolesServiceDeps): RolesService {
  /** Jira's names now, so a renamed group reads as Jira shows it and a deleted one is flagged. */
  async function lookup(principals: readonly Principal[]) {
    const groupIds = principals.flatMap((p) => (p.kind === 'group' ? [p.groupId] : []));
    const needsRoles = principals.some((p) => p.kind === 'project_role');
    const [groups, roles] = await Promise.all([
      deps.directory.groupNames(groupIds),
      needsRoles ? deps.directory.projectRoles() : Promise.resolve([]),
    ]);
    return {
      group: (groupId: string) => groups.get(groupId),
      role: (roleId: number) => roles.find((role) => role.roleId === roleId)?.name,
    };
  }

  async function view(current: SettingVersion<RoleMapping> | null): Promise<View> {
    const mapping = current?.doc ?? null;
    const names = await lookup(Object.values(mapping?.roles ?? {}).flat());
    const roles = MAPPABLE_ROLES.map((role) => {
      const holding = heldBy(mapping, role);
      const principals =
        holding.kind === 'mapped'
          ? holding.principals.map((principal) => {
              const name =
                principal.kind === 'group'
                  ? names.group(principal.groupId)
                  : names.role(principal.roleId);
              return { ...principal, name: name ?? principal.name, found: name !== undefined };
            })
          : [];
      return { role, holding: holding.kind, principals };
    });
    const by = current?.by ?? null;
    // A courtesy: the page shows the roles without the name of who changed them.
    const people = by ? await deps.jira.getUsers([by]).catch(() => []) : [];
    return {
      roles,
      changed: current && { version: current.version, at: current.at, by },
      people: people.map(({ accountId, displayName }) => ({ accountId, displayName })),
    };
  }

  /**
   * The mapping the save asks for. Principals already mapped keep the names
   * stored with them, unchecked, so a group deleted under one role never
   * blocks saving another; new ones are looked up in Jira, which must have them.
   */
  async function build(
    input: InputOf<'v1.roles.save'>,
    current: RoleMapping | null,
  ): Promise<RoleMapping> {
    const known = new Map(
      Object.values(current?.roles ?? {})
        .flat()
        .map((principal) => [principalId(principal), principal]),
    );
    const keyOf = (ref: PrincipalRef) =>
      ref.kind === 'group' ? `group:${ref.groupId}` : `role:${String(ref.roleId)}`;
    const fresh = Object.values(input.roles)
      .flat()
      .filter((ref) => !known.has(keyOf(ref)));
    const [groups, projectRoles] = await Promise.all([
      deps.directory.groupNames(
        fresh.flatMap((ref) => (ref.kind === 'group' ? [ref.groupId] : [])),
      ),
      fresh.some((ref) => ref.kind === 'project_role')
        ? deps.directory.projectRoles()
        : Promise.resolve([]),
    ]);
    const resolve = (ref: PrincipalRef): Principal => {
      const stored = known.get(keyOf(ref));
      if (stored) return stored;
      if (ref.kind === 'group') {
        const name = groups.get(ref.groupId);
        if (name === undefined) throw new ValidationError(NO_GROUP);
        return { kind: 'group', groupId: ref.groupId, name };
      }
      const name = projectRoles.find((r) => r.roleId === ref.roleId)?.name;
      if (name === undefined) throw new ValidationError(NO_ROLE);
      return { kind: 'project_role', roleId: ref.roleId, name };
    };
    const roles: RoleMapping['roles'] = {};
    for (const role of MAPPABLE_ROLES) {
      const principals = (input.roles[role] ?? []).map(resolve);
      // A role mapped to nothing is unmapped: its bootstrap applies again (P3).
      if (principals.length > 0) roles[role] = principals;
    }
    const mapping = parseRoleMapping({ schemaVersion: 1, roles });
    if (!mapping.success) {
      throw new ValidationError(mapping.error.issues[0]?.message, { cause: mapping.error });
    }
    const before = current ?? { schemaVersion: 1, roles: {} };
    if (canonicalJson(mapping.data) === canonicalJson(before)) {
      throw new ValidationError('Nothing changed.');
    }
    return mapping.data;
  }

  return {
    async get() {
      return view(await deps.mapping.current());
    },

    save: (accountId, input) =>
      saveSetting(
        { store: deps.mapping, sha256: deps.sha256, now: deps.now },
        {
          action: 'roles_save',
          input,
          by: accountId,
          reason: null,
          build: (current) => build(input, current?.doc ?? null),
          answer: async () => view(await deps.mapping.current()),
        },
      ),

    async search({ query }) {
      const needle = query.toLowerCase();
      const [groups, roles] = await Promise.all([
        deps.directory.searchGroups(query),
        deps.directory.projectRoles(),
      ]);
      return {
        groups: [...groups],
        projectRoles: roles.filter((role) => role.name.toLowerCase().includes(needle)),
      };
    },
  };
}
