import type { BriefPosted } from '../domain/brief/brief';
import type { FiredEscalations } from '../domain/escalation/escalations';
import type { FactProposal, FactProposalDismissal } from '../domain/classify/factProposals';
import type { EnteredFact } from '../domain/classify/facts';
import type {
  ApprovalRequestRecord,
  ApprovalWithdrawal,
  DraftApproval,
} from '../domain/drafts/approvals';
import type { DraftVersion } from '../domain/drafts/draft';
import type { ProposalDismissal, TextProposal } from '../domain/drafts/proposals';
import type { AffectedServicesRecord } from '../domain/impact/resolve';
import type { RecordChange } from '../domain/evidence/changes';
import type { IncidentRecords } from '../domain/obligations/records';
import type { StoredEvent } from '../domain/evidence/timeline';

export type { IncidentRecords, RecordChange, StoredEvent };

/** The last event of an incident's chain: what the next write must follow. */
export interface ChainHead {
  readonly seq: number;
  readonly hash: string;
}

export interface LoadedIncident {
  readonly records: IncidentRecords;
  /** The escalations already recorded (see `escalationsDue`). */
  readonly escalated: FiredEscalations;
  /** The affected services last recorded (ADR-25); null if nobody has recorded them. */
  readonly affected: AffectedServicesRecord | null;
  /** Facts people entered for the checklist, oldest first (F2 D9). */
  readonly facts: readonly EnteredFact[];
  /** Saved notice versions, oldest first (F5 D4). */
  readonly drafts: readonly DraftVersion[];
  /** Approvals of saved versions, oldest first (F6 A1). */
  readonly approvals: readonly DraftApproval[];
  /** Approvals taken back, oldest first (F6.2 R1). */
  readonly withdrawals: readonly ApprovalWithdrawal[];
  /** Requests for approval, oldest first (F6.2 R2). */
  readonly requests: readonly ApprovalRequestRecord[];
  /** Words agents proposed for narrative fields, oldest first (F5.3). */
  readonly proposals: readonly TextProposal[];
  /** Proposals people turned down (F5.3). */
  readonly dismissals: readonly ProposalDismissal[];
  /** Fact values agents proposed, oldest first (ADR-49). */
  readonly factProposals: readonly FactProposal[];
  /** Fact proposals people turned down (ADR-49). */
  readonly factDismissals: readonly FactProposalDismissal[];
  /** Null for an incident with no events yet. */
  readonly head: ChainHead | null;
  /** True for an incident the demo seed made (F12): every file from it says it is demo data. */
  readonly demo?: boolean;
  /** The latest regulatory brief posted (ADR-46); absent or null before the first. */
  readonly lastBrief?: BriefPosted | null;
}

/**
 * What a report across incidents folds (F11): the records and the approval
 * trail, without saved notice text or anything else a report never reads.
 */
export type ReportedIncident = Pick<LoadedIncident, 'records' | 'approvals' | 'requests' | 'facts'>;

/** A request already applied under an idempotency key. */
export interface AppliedRequest {
  readonly issueId: string;
  readonly requestHash: string;
}

export interface AppendRequest {
  /** Jira's issue id: stable when an issue moves project, unlike its key. */
  readonly issueId: string;
  readonly issueKey: string;
  /** The head the change was validated against; the write lands right after it or not at all. */
  readonly expectedHead: ChainHead | null;
  readonly idempotencyKey: string;
  /** Hash of the request's content, so a reused key with other content is refused. */
  readonly requestHash: string;
  readonly change: RecordChange;
  /** The account that took the action, or `system`. */
  readonly actor: string;
  readonly at: string;
}

/**
 * Stores an incident's evidence chain, from which its records are rebuilt
 * (ADR-20). Each legal action is one append, so the record and its evidence
 * are written together or not at all (docs/standards/api.md).
 */
export interface IncidentStorePort {
  load(issueId: string): Promise<LoadedIncident>;
  /** Many incidents at once, for pages across incidents: one answer per id, in the order asked. */
  loadMany(issueIds: readonly string[]): Promise<readonly LoadedIncident[]>;
  /**
   * Many incidents for a report (F11): only the events a report folds, so a
   * chunk's answer stays small however long the notices are. In the order asked.
   */
  loadReports(issueIds: readonly string[]): Promise<readonly ReportedIncident[]>;
  /** Every event of the incident exactly as stored, oldest first (F7 V6). */
  chain(issueId: string): Promise<readonly StoredEvent[]>;
  findApplied(idempotencyKey: string): Promise<AppliedRequest | null>;
  /**
   * Ids of real incidents with events at or after `since`, most recently active
   * first, at most `limit`. Drills are left out: their events carry virtual time.
   */
  activeSince(since: string, limit: number): Promise<readonly string[]>;
  /**
   * `appended`, `conflict` when another write moved the head (reload and
   * re-validate), or `duplicate` when the idempotency key is already used.
   */
  append(request: AppendRequest): Promise<'appended' | 'conflict' | 'duplicate'>;
}
