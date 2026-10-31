import type { Role } from '@clockwork/shared';

/** The Clockwork roles a caller holds on a project, and where they came from. */
export interface ProjectAccess {
  readonly roles: readonly Role[];
  /** `project_admin`: no roles are mapped yet, so project admins act for them (design D6). */
  readonly source: 'mapped' | 'project_admin' | 'none';
  /** Jira administrators may load the demo profile and, later, edit configuration. */
  readonly jiraAdmin: boolean;
  /** Jira's Edit issues permission: who may record an incident's affected services. */
  readonly canEditIssues: boolean;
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
  /**
   * The active people who hold any of these roles on a project, to ask for an
   * approval (F6.2 R2). Until role mapping ships, the project's administrators
   * hold Compliance, Legal and DPO, and nobody holds the others.
   */
  holders(request: {
    readonly projectKey: string;
    readonly roles: readonly Role[];
  }): Promise<readonly string[]>;
}
