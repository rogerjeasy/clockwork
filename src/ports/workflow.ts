/** What the workflow guard needs to know about an issue, read as the app (F11). */
export interface GuardedIssue {
  readonly id: string;
  readonly key: string;
  readonly createdAt: string;
  readonly labels: readonly string[];
}

/**
 * Jira as the workflow validator reads it. The validator runs with no user
 * session for Clockwork to act as, so this reads as the app (ARCHITECTURE.md §15).
 */
export interface WorkflowJiraPort {
  /** The key of a status's category: `new`, `indeterminate` or `done`. */
  statusCategory(statusId: string): Promise<string>;
  issue(issueId: string): Promise<GuardedIssue>;
}
