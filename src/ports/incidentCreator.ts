/** A Jira project that uses an incident issue type, so the Clockwork panel shows on its incidents. */
export interface IncidentProject {
  readonly key: string;
  readonly id: string;
  readonly name: string;
  /** The incident issue type to create issues with. */
  readonly issueTypeId: string;
}

/**
 * Creates incidents in Jira: the demo seed's (F12) and Drill Mode's (F10).
 * Implementations act as the calling user, so Jira's own Create issues
 * permission decides where they may create one.
 */
export interface IncidentCreator {
  /** Projects with an incident issue type, in which the caller may create issues. */
  incidentProjects(): Promise<readonly IncidentProject[]>;
  create(input: {
    projectKey: string;
    issueTypeId: string;
    summary: string;
    /** Plain text; paragraphs separated by blank lines. */
    description: string;
    labels: readonly string[];
    /**
     * Issue properties set by the same request that creates the issue, so the
     * issue is never without them (Jira's `properties` on create).
     */
    properties?: readonly { key: string; value: unknown }[];
  }): Promise<{ key: string; id: string }>;
}
