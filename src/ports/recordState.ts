import type { SpaceAccessMode } from './confluence';

// Where each incident's Confluence record stands (F7.3). Bookkeeping, not
// evidence: the evidence log stays the record (ADR-20), and losing this state
// only makes the next sync find the space and page again by key and title.

/** The Regulatory Records space Clockwork writes to. */
export interface SpaceState {
  readonly spaceId: string;
  readonly spaceKey: string;
  readonly url: string | null;
  readonly mode: SpaceAccessMode;
  /** False for a space that existed before Clockwork: its access is left to Confluence (F7 C1). */
  readonly managedAccess: boolean;
  /** The groups given the viewer role at the last sync. */
  readonly readerGroupIds: readonly string[];
}

/** Whether Clockwork could reach Confluence at the last attempt. */
export interface ReachState {
  readonly status: 'available' | 'unavailable';
  readonly at: string;
}

export interface IncidentRecordState {
  readonly issueKey: string;
  readonly pageId: string;
  readonly pageVersion: number;
  readonly url: string | null;
  /** The last event the page shows. */
  readonly syncedSeq: number;
  readonly syncedAt: string;
  /** Files uploaded once, by name: each filed notice. */
  readonly attached: readonly string[];
  /** Whether the incident has its one link comment (F7 C5). */
  readonly commented: boolean;
}

export interface RecordStatePort {
  reach(): Promise<ReachState | null>;
  saveReach(state: ReachState): Promise<void>;
  space(): Promise<SpaceState | null>;
  saveSpace(state: SpaceState): Promise<void>;
  incident(issueId: string): Promise<IncidentRecordState | null>;
  saveIncident(issueId: string, state: IncidentRecordState): Promise<void>;
  /** Forgets an incident's page, once withdrawn. */
  clearIncident(issueId: string): Promise<void>;
}
