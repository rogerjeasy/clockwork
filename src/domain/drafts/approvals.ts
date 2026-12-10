import type { Role } from '@clockwork/shared';
import type { RecordChange } from '../evidence/changes';
import type { DraftVersion } from './draft';

/**
 * An approval of one saved version of a notice, stored as a `draft.approved`
 * evidence event (F6 A1, A10). It binds to the version and its content hash,
 * so any later save leaves it in the record but no longer applying.
 */
export interface DraftApproval {
  readonly id: string;
  readonly obligationKey: string;
  readonly version: number;
  readonly contentHash: string;
  /** The role approved as: one of those the obligation's rule requires. */
  readonly role: Role;
  readonly by: string;
  readonly at: string;
  readonly comment: string | null;
  /**
   * Set when the approver wrote the text, or approved another role, and
   * four-eyes was waived because the incident is Clockwork's demo data
   * (ADR-52). Absent on every approval of a real incident.
   */
  readonly fourEyesWaived?: 'demo' | undefined;
}

/** An approval taken back by the person who gave it, before filing (F6.2 R1). */
export interface ApprovalWithdrawal {
  readonly id: string;
  readonly approvalId: string;
  readonly obligationKey: string;
  readonly version: number;
  readonly role: Role;
  readonly by: string;
  readonly at: string;
  readonly reason: string;
}

/** A request for approval, sent as an internal comment that @mentions who could give it (F6.2 R2). */
export interface ApprovalRequest {
  readonly id: string;
  readonly obligationKey: string;
  readonly version: number;
  /** The roles still missing when it was asked. */
  readonly roles: readonly Role[];
  readonly mentioned: readonly string[];
  readonly by: string;
  readonly at: string;
}

/** A request as the record reads it: whether its comment reached Jira (F6.2 R4). */
export interface ApprovalRequestRecord extends ApprovalRequest {
  /** False once a follow-up event says Jira did not post the comment, so nobody was asked. */
  readonly notified: boolean;
}

/** Why a person cannot approve a version in a role (F6 A2, A3). */
export type ApprovalRefusal =
  'not_required' | 'role_done' | 'no_role' | 'four_eyes' | 'already_approved';

/** Every approval still standing, oldest first: a withdrawn one no longer counts (F6.2 R1). */
export function approvalsOf(changes: readonly RecordChange[]): DraftApproval[] {
  const withdrawn = new Set(withdrawalsOf(changes).map((w) => w.approvalId));
  return changes.flatMap((change) =>
    change.kind === 'draft_approved' && !withdrawn.has(change.approval.id) ? [change.approval] : [],
  );
}

/** Every withdrawal, oldest first. */
export function withdrawalsOf(changes: readonly RecordChange[]): ApprovalWithdrawal[] {
  return changes.flatMap((change) =>
    change.kind === 'draft_approval_withdrawn' ? [change.withdrawal] : [],
  );
}

/** Every request for approval, oldest first, with whether anyone was notified. */
export function requestsOf(changes: readonly RecordChange[]): ApprovalRequestRecord[] {
  const unposted = new Set(
    changes.flatMap((c) => (c.kind === 'approval_request_unposted' ? [c.requestId] : [])),
  );
  return changes.flatMap((change) =>
    change.kind === 'approval_requested'
      ? [{ ...change.request, notified: !unposted.has(change.request.id) }]
      : [],
  );
}

/**
 * How far a notice's approval has come (F6.2 R8): its latest saved version,
 * the approvals that apply to it and the required roles still missing. The
 * one reading the board, the wall, the reminders and the Drafts tab share.
 */
export function approvalProgress(
  obligation: { readonly key: string; readonly approvals: readonly Role[] },
  drafts: readonly DraftVersion[],
  approvals: readonly DraftApproval[],
): {
  readonly version: number | null;
  readonly approved: readonly DraftApproval[];
  readonly missing: readonly Role[];
} {
  const latest = drafts.findLast((d) => d.obligationKey === obligation.key);
  const version = latest?.version ?? null;
  return {
    version,
    approved: version === null ? [] : approvalsFor(approvals, obligation.key, version),
    missing: missingApprovals(obligation.approvals, approvals, obligation.key, version),
  };
}

/** The approvals that apply to one version of one notice. */
export function approvalsFor(
  approvals: readonly DraftApproval[],
  obligationKey: string,
  version: number,
): DraftApproval[] {
  return approvals.filter((a) => a.obligationKey === obligationKey && a.version === version);
}

/**
 * The required roles with no approval on the version named (F6 A5); every
 * required role when none is named, since no approved text is then on record.
 */
export function missingApprovals(
  required: readonly Role[],
  approvals: readonly DraftApproval[],
  obligationKey: string,
  version: number | null,
): Role[] {
  const given =
    version === null ? [] : approvalsFor(approvals, obligationKey, version).map((a) => a.role);
  return required.filter((role) => !given.includes(role));
}

export interface ApprovalAttempt {
  readonly required: readonly Role[];
  /** The roles the approver holds. */
  readonly held: readonly Role[];
  readonly approvals: readonly DraftApproval[];
  /** The notice's saved versions, oldest first: whoever wrote the text is found among them. */
  readonly versions: readonly DraftVersion[];
  readonly version: DraftVersion;
  readonly approver: string;
  /**
   * Waives four-eyes: the author may approve, and one person may approve
   * several roles. Only Clockwork's demo data may ask for it (ADR-52).
   */
  readonly waiveFourEyes?: boolean;
}

/**
 * Who wrote the text of a version (four-eyes, F6 A3): everyone who saved a
 * version of the notice since the last one that carried every required
 * approval. A later save by someone else, even a masking click, never makes
 * the author of the text its approver.
 */
export function authorsOf(attempt: Omit<ApprovalAttempt, 'held' | 'approver'>): Set<string> {
  const { versions, version } = attempt;
  const upTo = versions.filter((v) => v.version <= version.version);
  const lastApproved = upTo.findLast(
    (v) =>
      v.version < version.version &&
      missingApprovals(attempt.required, attempt.approvals, v.obligationKey, v.version).length ===
        0,
  );
  const since = upTo.filter((v) => v.version > (lastApproved?.version ?? 0));
  return new Set([version.savedBy, ...since.map((v) => v.savedBy)]);
}

/**
 * Why this person cannot approve this version in this role, or null when they
 * can. One approval per role per version, and one role per person per version,
 * so two required roles take two people; no author of the text may approve
 * it (four-eyes, `authorsOf`).
 */
export function approvalRefusal(attempt: ApprovalAttempt & { readonly role: Role }) {
  const { version, approver, role } = attempt;
  const given = approvalsFor(attempt.approvals, version.obligationKey, version.version);
  let refusal: ApprovalRefusal | null = null;
  if (!attempt.required.includes(role)) refusal = 'not_required';
  else if (given.some((a) => a.role === role)) refusal = 'role_done';
  else if (!attempt.held.includes(role)) refusal = 'no_role';
  else if (attempt.waiveFourEyes === true) refusal = null;
  else if (authorsOf(attempt).has(approver)) refusal = 'four_eyes';
  else if (given.some((a) => a.by === approver)) refusal = 'already_approved';
  return refusal;
}

/**
 * The open roles this person is kept from approving only by four-eyes: they
 * wrote the text, or approved another role. On demo data they may approve
 * these with four-eyes waived (ADR-52).
 */
export function waivableRoles(attempt: ApprovalAttempt): Role[] {
  const { version } = attempt;
  return missingApprovals(
    attempt.required,
    attempt.approvals,
    version.obligationKey,
    version.version,
  ).filter((role) => {
    const refusal = approvalRefusal({ ...attempt, role, waiveFourEyes: false });
    return refusal === 'four_eyes' || refusal === 'already_approved';
  });
}

/**
 * The roles this person may approve the version as now, and when there are
 * none, why: `done` once every required role has approved, `not_required` when
 * the notice needs no approval, else the most telling refusal (F6 A8).
 */
export function approvalOptions(attempt: ApprovalAttempt): {
  readonly canApproveAs: readonly Role[];
  readonly blocked: 'not_required' | 'done' | 'four_eyes' | 'already_approved' | 'no_role' | null;
} {
  if (attempt.required.length === 0) return { canApproveAs: [], blocked: 'not_required' };
  const { version } = attempt;
  const open = missingApprovals(
    attempt.required,
    attempt.approvals,
    version.obligationKey,
    version.version,
  );
  if (open.length === 0) return { canApproveAs: [], blocked: 'done' };
  const refusals = open.map((role) => ({ role, refusal: approvalRefusal({ ...attempt, role }) }));
  const canApproveAs = refusals.filter((r) => r.refusal === null).map((r) => r.role);
  if (canApproveAs.length > 0) return { canApproveAs, blocked: null };
  // Every open role is refused for one of three reasons; name the one that
  // tells the person most.
  const reasons = new Set(refusals.map((r) => r.refusal));
  const blocked = reasons.has('four_eyes')
    ? 'four_eyes'
    : reasons.has('already_approved')
      ? 'already_approved'
      : 'no_role';
  return { canApproveAs, blocked };
}
