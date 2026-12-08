/** A JSM customer organisation, as Jira names it. */
export interface Organization {
  readonly id: string;
  readonly name: string;
}

/** What else an organisation is part of, beyond the demo. */
export interface OrganizationUsage {
  /** Whether any customer or user belongs to it. */
  readonly members: boolean;
  /** Whether a service desk other than the demo's has it. */
  readonly otherDesks: boolean;
  /** The ids of requests shared with it (at most 50), the demo's own among them. */
  readonly requestIds: readonly string[];
}

/** The incident's Organizations request field (JSM, every plan). Implementations read as the user. */
export interface OrganizationsPort {
  /**
   * The organisations named on the issue; empty when none are, or when the site
   * has no Organizations field. Throws when Jira will not say.
   */
  onIssue(issueKey: string): Promise<readonly Organization[]>;
  /** The site's organisations by name, for linking a catalogue customer to one (F1.2 C7). */
  all(): Promise<readonly Organization[]>;
}

/** JSM organisations on a service desk, for the demo seed (design D11). Implementations act as the user. */
export interface ServiceDeskPort {
  /** The id of a project's service desk, or null when the project has none. */
  serviceDeskOf(projectKey: string): Promise<string | null>;
  /**
   * The id of each named organisation, creating those that do not exist.
   * Throws PermissionError when the caller may not create organisations.
   */
  ensureOrganizations(names: readonly string[]): Promise<ReadonlyMap<string, string>>;
  /** Adds organisations to a service desk; ones already there are fine. */
  addToServiceDesk(serviceDeskId: string, orgIds: readonly string[]): Promise<void>;
  /**
   * Adds organisations to the issue's Organizations field, keeping any already
   * there: `set`, or `no_field` on a site without the field. Jira refuses (400)
   * when the field is not on the work type's screens.
   */
  addToIssue(issueKey: string, orgIds: readonly string[]): Promise<'set' | 'no_field'>;
  /**
   * Who else uses an organisation the demo created (F12, ADR-38), or `gone`
   * when it no longer exists. Throws PermissionError when the caller may not read it.
   */
  usage(orgId: string, serviceDeskId: string): Promise<OrganizationUsage | 'gone'>;
  /**
   * Deletes an organisation the demo created (F12); `gone` when it no longer
   * exists. Throws PermissionError when the caller may not.
   */
  deleteOrganization(orgId: string): Promise<'deleted' | 'gone'>;
}
