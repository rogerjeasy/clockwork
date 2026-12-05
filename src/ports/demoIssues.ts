/** An issue carrying a label, as the demo seed finds it again. */
export interface LabelledIssue {
  readonly id: string;
  readonly key: string;
  readonly summary: string;
}

/** What removing a demo incident did. */
export type DemoIssueRemoval =
  | 'deleted'
  /** Already gone from Jira. */
  | 'gone'
  /** Someone took the demo label off: it is theirs now, and stays. */
  | 'unlabelled'
  | 'not_permitted';

/**
 * The demo's incidents in Jira beyond creating them (F12): finding them again,
 * resolving the past ones, deleting them on removal. Implementations act as the app.
 */
export interface DemoIssuesPort {
  /** The project's issues with this label, newest first, at most 50. */
  findLabelled(projectKey: string, label: string): Promise<readonly LabelledIssue[]>;
  /** Moves the issue to a done status; false when its workflow offers no way there. */
  resolve(issueId: string): Promise<boolean>;
  /** Deletes the issue if it still carries the label. */
  remove(issueId: string, label: string): Promise<DemoIssueRemoval>;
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
