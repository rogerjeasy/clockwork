/**
 * The words people wrote on an incident, as plain text, read as the calling
 * user: what a fact proposal's quote is checked against (ADR-49).
 */
export interface IncidentTextPort {
  /** The description; empty when there is none. */
  description(issueKey: string): Promise<string>;
  /** One comment; null when the incident has no such comment the user can see. */
  comment(issueKey: string, commentId: string): Promise<string | null>;
}
