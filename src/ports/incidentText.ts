/** One comment's words, and whether Jira limits who may read it. */
export interface IncidentComment {
  readonly text: string;
  /**
   * True when the comment is visible only to a project role or a group. Its
   * words never go on the record, which everyone who sees the incident reads
   * (ADR-49). A JSM internal note is not restricted: it is for agents, who
   * are the panel's viewers.
   */
  readonly restricted: boolean;
}

/**
 * The words people wrote on an incident, as plain text, read as the calling
 * user: what a fact proposal's quote is checked against (ADR-49).
 */
export interface IncidentTextPort {
  /** The description; empty when there is none. */
  description(issueKey: string): Promise<string>;
  /** One comment; null when the incident has no such comment the user can see. */
  comment(issueKey: string, commentId: string): Promise<IncidentComment | null>;
}
