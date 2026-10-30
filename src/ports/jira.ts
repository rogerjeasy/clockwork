/** The incident facts Clockwork reads from Jira. Times are UTC instants. */
export interface JiraIssue {
  /** Stable for the life of the issue; the key changes if it moves project. */
  readonly id: string;
  readonly key: string;
  readonly projectKey: string;
  readonly createdAt: string;
  /** When the incident was resolved; null while open, absent where it was not read. */
  readonly resolvedAt?: string | null | undefined;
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

/** An incident as the scheduled tick sees it. */
export interface TrackedIncident extends JiraIssue {
  /** Mentioned when an obligation has no named owner; null when unassigned. */
  readonly assignee: string | null;
}

/** Finds the incidents whose clocks may still run. Implementations read as the app. */
export interface IncidentSearchPort {
  /** Incidents created at or after `createdSince`, newest first, at most `limit`. */
  recentIncidents(createdSince: string, limit: number): Promise<readonly TrackedIncident[]>;
  /** The given issues, in no particular order; ones that no longer exist are left out. */
  incidentsByIds(issueIds: readonly string[]): Promise<readonly TrackedIncident[]>;
}
