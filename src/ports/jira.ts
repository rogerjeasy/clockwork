/** The incident facts Clockwork reads from Jira. Times are UTC instants. */
export interface JiraIssue {
  readonly key: string;
  readonly createdAt: string;
}

/** What services may ask of Jira. Implementations read as the calling user. */
export interface JiraPort {
  getIssue(issueKey: string): Promise<JiraIssue>;
}
