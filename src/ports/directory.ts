/** Jira's groups and project roles, for choosing what holds a Clockwork role (F1.1 P3). */
export interface DirectoryPort {
  /** Groups whose names contain `query`, at most 20. */
  searchGroups(query: string): Promise<readonly { groupId: string; name: string }[]>;
  /** The site's project roles that company-managed projects share; team-managed ones are left out. */
  projectRoles(): Promise<readonly { roleId: number; name: string; description: string }[]>;
  /** The current names of these groups; a group Jira no longer has is absent. */
  groupNames(groupIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
