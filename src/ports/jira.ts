/** The incident facts Clockwork reads from Jira. Times are UTC instants. */
export interface JiraIssue {
  /** Stable for the life of the issue; the key changes if it moves project. */
  readonly id: string;
  readonly key: string;
  /** Absent where it was not read. */
  readonly summary?: string | undefined;
  readonly projectKey: string;
  readonly createdAt: string;
  /** When the incident was resolved; null while open, absent where it was not read. */
  readonly resolvedAt?: string | null | undefined;
  /**
   * True when an issue security level narrows who may see the incident; absent
   * where it was not read. Clockwork then keeps no Confluence record (F7 C10).
   */
  readonly secured?: boolean | undefined;
  /**
   * The drill that created the incident, stamped on it at creation (issue
   * property `clockwork.drill`, ADR-39); absent on a real incident. Until its
   * `drill_started` is recorded, this is what keeps it from being treated as real.
   */
  readonly drillId?: string | undefined;
  /** True when the incident sits in a status of Jira's Done category; absent where it was not read. */
  readonly done?: boolean | undefined;
  /** The issue's Jira labels; absent where they were not read. */
  readonly labels?: readonly string[] | undefined;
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
  readonly summary: string;
  readonly projectName: string;
  /** Mentioned when an obligation has no named owner; null when unassigned. */
  readonly assignee: string | null;
  /**
   * The issue's labels, where they were read: `clockwork-drill` marks a drill
   * incident and `clockwork-demo` one the demo seed created.
   */
  readonly labels?: readonly string[] | undefined;
  /**
   * The `clockwork.state` property as Jira holds it, in canonical JSON, so the
   * tick can tell a stale or overwritten copy (ADR-48); absent where there is none.
   */
  readonly jqlStateJson?: string | undefined;
}

export interface IncidentProject {
  readonly key: string;
  readonly name: string;
  /** False when the project has no issue type the panel shows on, so no clock can run there. */
  readonly hasIncidentTypes: boolean;
}

/**
 * Finds the incidents whose clocks may still run, as the app (the tick) or as
 * the user (pages), in one project when `projectKey` is given.
 */
export interface IncidentSearchPort {
  /** Incidents created at or after `createdSince`, newest first, at most `limit`. */
  recentIncidents(
    createdSince: string,
    limit: number,
    projectKey?: string,
  ): Promise<readonly TrackedIncident[]>;
  /** The given issues, in no particular order; ones that no longer exist, or are hidden, are left out. */
  incidentsByIds(
    issueIds: readonly string[],
    projectKey?: string,
  ): Promise<readonly TrackedIncident[]>;
  /** A project's name and whether it uses an incident issue type; null if the caller cannot see it. */
  project(projectKey: string): Promise<IncidentProject | null>;
}

/** Finds incidents by when they were created, for reports over a period (F11). */
export interface IncidentHistoryPort {
  /**
   * Incidents created in [start, end), newest first, at most `limit`, with
   * their labels; `capped` when the period holds more. Only in `projectKeys`
   * when given (none for an empty list). Read as the user: Jira leaves out
   * what the caller cannot browse.
   */
  createdBetween(
    start: string,
    end: string,
    limit: number,
    projectKeys?: readonly string[],
  ): Promise<{ readonly incidents: readonly TrackedIncident[]; readonly capped: boolean }>;
  /** The keys of the projects the caller can browse that use an incident issue type. */
  incidentProjects(): Promise<readonly string[]>;
}
