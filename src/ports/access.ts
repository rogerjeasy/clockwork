import type { Role } from '@clockwork/shared';

/** The Clockwork roles a caller holds on a project, and where they came from. */
export interface ProjectAccess {
  readonly roles: readonly Role[];
  /**
   * `mapped`: every role held comes from the role mapping; `project_admin`: some
   * come from the bootstrap, for roles nothing is mapped to yet (D6, F1.1 P3).
   */
  readonly source: 'mapped' | 'project_admin' | 'none';
  /** Jira administrators may load the demo profile and, later, edit configuration. */
  readonly jiraAdmin: boolean;
  /** Jira's Edit issues permission: who may record an incident's affected services. */
  readonly canEditIssues: boolean;
}

/** The Clockwork roles a caller holds across the site, for site-wide settings (F1.1 P2). */
export interface SiteAccess {
  /** Only roles granted through groups: a project role grants a role on one project. */
  readonly roles: readonly Role[];
  readonly jiraAdmin: boolean;
}

/** Resolves roles server-side; the UI only ever hides what this denies. */
export interface AccessPort {
  /**
   * The calling user's access on a project. Implementations ask Jira as that
   * user; `accountId` identifies them for caching.
   */
  forProject(request: {
    readonly accountId: string;
    readonly projectKey: string;
  }): Promise<ProjectAccess>;
  /** The calling user's access across the site. */
  forSite(request: { readonly accountId: string }): Promise<SiteAccess>;
  /**
   * Whether the calling user is a Jira admin, asked of Jira alone: the admin
   * page must open even when the role mapping it repairs cannot be read.
   */
  jiraAdmin(request: { readonly accountId: string }): Promise<boolean>;
  /**
   * The active people who hold any of these roles on a project, to ask for an
   * approval (F6.2 R2): the members of a mapped role's groups and project roles,
   * or, for a role nothing is mapped to, the project's administrators.
   */
  holders(request: {
    readonly projectKey: string;
    readonly roles: readonly Role[];
  }): Promise<readonly string[]>;
}
