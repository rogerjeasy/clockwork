/** The incident facts Clockwork reads from Jira. Times are UTC instants. */
export interface JiraIssue {
  /** Stable for the life of the issue; the key changes if it moves project. */
  readonly id: string;
  readonly key: string;
  readonly projectKey: string;
  readonly createdAt: string;
}

/** A Jira user as shown on the board. */
export interface JiraUser {
  readonly accountId: string;
  readonly displayName: string;
}

/** What services may ask of Jira. Implementations read as the calling user. */
export interface JiraPort {
  getIssue(issueKey: string): Promise<JiraIssue>;
  /** Display names for account ids; unknown or hidden accounts are left out. */
  getUsers(accountIds: readonly string[]): Promise<readonly JiraUser[]>;
}
