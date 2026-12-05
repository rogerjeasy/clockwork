import type { DrillReport } from '@clockwork/shared';

// Drill Mode's register (F10, ADR-39). The drill incident's evidence chain is
// the record of how its time runs and when it ended; this register lists the
// drills for the Drills page, keeps their reports, and holds the beat counter
// that makes the drill queue's chained events idempotent.

/** The incident a drill created. */
export interface DrillIssue {
  readonly id: string;
  readonly key: string;
  readonly summary: string;
}

/** Where the drill's time began and stops at the latest (real time); see `DrillStart`. */
export interface DrillRun {
  readonly startedAt: string;
  readonly stopsBy: string;
}

/** How the drill ended; `endedAt` is real time. */
export interface DrillStop {
  readonly reason: 'ended' | 'completed' | 'time_limit';
  readonly endedAt: string;
}

/** What starting a drill asked for. */
export interface DrillRequest {
  readonly scenario: string;
  readonly projectKey: string;
  /** One legal entity to exercise; null for every entity. */
  readonly entityId: string | null;
  readonly compression: number;
}

export interface StoredDrill extends DrillRequest {
  readonly id: string;
  /** `starting` until its incident exists; `running`; `ended` once its report is written. */
  readonly status: 'starting' | 'running' | 'ended';
  readonly startedBy: string;
  /** Real time the drill was asked for. */
  readonly createdAt: string;
  readonly issue: DrillIssue | null;
  /** Set with the incident. */
  readonly run: DrillRun | null;
  /** Set with the report. */
  readonly end: DrillStop | null;
  readonly report: DrillReport | null;
  /** The last beat of the drill queue that ran, and when (real time). */
  readonly beat: number;
  readonly beatAt: string | null;
}

export interface NewDrill extends DrillRequest {
  readonly id: string;
  readonly startedBy: string;
  readonly createdAt: string;
  readonly idempotencyKey: string;
  /** Hash of the request without its key, so a reused key with other content is refused. */
  readonly requestHash: string;
}

export interface DrillStorePort {
  /**
   * Registers a drill under its idempotency key. When the key is taken, answers
   * with the drill already registered and the hash of the request that did it.
   */
  reserve(
    drill: NewDrill,
  ): Promise<
    | { readonly outcome: 'reserved' }
    | { readonly outcome: 'exists'; readonly drill: StoredDrill; readonly requestHash: string }
  >;
  get(id: string): Promise<StoredDrill | null>;
  /** The most recently started drills, newest first. */
  list(limit: number): Promise<readonly StoredDrill[]>;
  /** How many drills are running. */
  running(): Promise<readonly StoredDrill[]>;
  /**
   * Leases the creation of a starting drill's incident to one caller: true when
   * no incident is recorded and no lease was taken since `staleBefore`.
   */
  leaseStart(id: string, at: string, staleBefore: string): Promise<boolean>;
  /**
   * Records the incident Jira created for a starting drill, right after it was
   * created. The first recorded stays: answers with the drill's incident, which
   * may be another's; null when the drill is gone.
   */
  recordIssue(id: string, issue: DrillIssue): Promise<DrillIssue | null>;
  /** The drill's recorded incident is set up: it is running. Only a starting drill moves. */
  attachIssue(id: string, issue: DrillIssue, run: DrillRun): Promise<void>;
  /** Drills still starting that were asked for before `createdBefore`. */
  starting(createdBefore: string): Promise<readonly StoredDrill[]>;
  /** Closes a starting drill that never got an incident. */
  abandon(id: string): Promise<void>;
  /** Counts one more restart of a drill's beat; false once `max` were counted. */
  countRestart(id: string, max: number): Promise<boolean>;
  /**
   * Claims beat `beat` of a running drill, which follows `beat - 1`. False when
   * another delivery claimed it first or the drill no longer runs.
   */
  claimBeat(id: string, beat: number, at: string): Promise<boolean>;
  /** The drill ended and its report is written. */
  finish(id: string, end: DrillStop, report: DrillReport): Promise<void>;
}
