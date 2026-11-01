/** Schedules the Confluence record's work on the async queue (F7 C4). */
export interface RecordQueuePort {
  /** An incident's evidence changed: its record page follows shortly. */
  incidentChanged(issueId: string): Promise<void>;
  /** Someone asked for the record now (F7 C8): no delay. */
  incidentNow(issueId: string): Promise<void>;
  /** The groups holding an evidence role changed: the space's readers follow. */
  readersChanged(): Promise<void>;
}
