// Creating incidents in Jira Service Management (F12; shared with Drill Mode,
// F10). The interface is fixed across streams: keep it exactly as it is.

/** A JSM project whose Incident work type Clockwork's panel and clocks run on. */
export interface IncidentProjectRef {
  readonly key: string;
  readonly id: string;
  readonly name: string;
  /** The id of its `Incident` or `[System] Incident` work type. */
  readonly issueTypeId: string;
}

export interface IncidentCreator {
  /** The Jira Service Management projects with an Incident work type, by name. */
  incidentProjects(): Promise<
    readonly { key: string; id: string; name: string; issueTypeId: string }[]
  >;
  /**
   * Creates an incident; `description` is plain text, paragraphs separated by a
   * blank line. `properties` are issue properties set in the create call itself,
   * so the issue never exists without them.
   */
  create(input: {
    projectKey: string;
    issueTypeId: string;
    summary: string;
    description: string;
    labels: readonly string[];
    properties?: readonly { key: string; value: unknown }[];
  }): Promise<{ key: string; id: string }>;
}
