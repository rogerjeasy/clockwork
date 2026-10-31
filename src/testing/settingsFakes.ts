import type { DirectoryPort } from '../ports/directory';
import type { JiraPort, JiraUser } from '../ports/jira';

// Fakes for the site-wide settings services (F1.1).

export const GROUPS = [
  { groupId: 'g-compliance', name: 'compliance-team' },
  { groupId: 'g-legal', name: 'company-legal' },
  { groupId: 'g-devs', name: 'jira-developers' },
] as const;

export const PROJECT_ROLES = [
  { roleId: 10002, name: 'Administrators', description: 'Project administrators' },
  { roleId: 10100, name: 'Compliance', description: 'Compliance owners' },
] as const;

/** Jira's groups and project roles, as the Roles page's pickers read them. */
export function createFakeDirectory(
  groups: readonly { groupId: string; name: string }[] = GROUPS,
  roles: readonly { roleId: number; name: string; description: string }[] = PROJECT_ROLES,
): DirectoryPort {
  return {
    searchGroups: (query) =>
      Promise.resolve(groups.filter((group) => group.name.includes(query.toLowerCase()))),
    projectRoles: () => Promise.resolve(roles),
    groupNames: (ids) =>
      Promise.resolve(
        new Map(groups.filter((g) => ids.includes(g.groupId)).map((g) => [g.groupId, g.name])),
      ),
  };
}

/** Names for account ids; `forbidden` refuses, as Jira does for a caller without Browse users. */
export function fakeUsers(
  users: readonly JiraUser[] | 'forbidden' = [],
): Pick<JiraPort, 'getUsers'> {
  return {
    getUsers: (ids) =>
      users === 'forbidden'
        ? Promise.reject(new Error('forbidden'))
        : Promise.resolve(users.filter((user) => ids.includes(user.accountId))),
  };
}
