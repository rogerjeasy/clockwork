/** An issue carrying a label, as the demo seed finds it again. */
export interface LabelledIssue {
  readonly id: string;
  readonly key: string;
  readonly summary: string;
}

/** A demo incident as it stands in Jira, for deciding whether removing the demo may delete it. */
export interface DemoIssueState {
  readonly labels: readonly string[];
  /** The proof the app wrote on it when the demo created it, or null when there is none. */
  readonly mark: string | null;
  readonly subtasks: number;
  /** Whether anyone but an app changed it or commented on it since it was created. */
  readonly changedByPeople: boolean;
}

/** What deleting an issue did; `refused` when Jira would not (it gained sub-tasks meanwhile). */
export type DemoIssueDeletion = 'deleted' | 'gone' | 'not_permitted' | 'refused';

/**
 * The demo's incidents in Jira beyond creating them (F12, ADR-38): proving
 * they are the demo's, resolving the past ones, deleting them on removal.
 * Implementations act as the app.
 */
export interface DemoIssuesPort {
  /** The project's issues with this label, newest first, at most 50. Anyone can add a label: never proof on its own. */
  findLabelled(projectKey: string, label: string): Promise<readonly LabelledIssue[]>;
  /** Writes the demo's proof on an issue the demo just created. */
  mark(issueId: string, proof: string): Promise<void>;
  /** The proof on an issue, or null when it has none. */
  markOf(issueId: string): Promise<string | null>;
  /** Moves the issue to a done status; false when its workflow offers no way there. */
  resolve(issueId: string): Promise<boolean>;
  /** The issue as removal judges it, or why it cannot be read. */
  inspect(issueId: string): Promise<DemoIssueState | 'gone' | 'not_permitted'>;
  /** Deletes the issue, never its sub-tasks. */
  delete(issueId: string): Promise<DemoIssueDeletion>;
  /** The app's own Jira account, which the demo records its events as. */
  appAccountId(): Promise<string>;
}

/** Creating a Jira Service Management project for incidents (F12), as the Jira admin who asks. */
export interface ServiceProjectPort {
  /** Creates a project from the IT service management template, which brings the Incident work type. */
  createItsmProject(input: {
    readonly key: string;
    readonly name: string;
    readonly leadAccountId: string;
  }): Promise<{ readonly key: string; readonly id: string }>;
}
