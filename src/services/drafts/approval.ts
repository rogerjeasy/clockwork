import { ROLE_LABELS, type ApprovalView, type InputOf, type Role } from '@clockwork/shared';
import {
  approvalOptions,
  approvalRefusal,
  missingApprovals,
  waivableRoles,
  type ApprovalRefusal,
  type ApprovalRequestRecord,
  type ApprovalWithdrawal,
  type DraftApproval,
} from '../../domain/drafts/approvals';
import type { DraftVersion } from '../../domain/drafts/draft';
import { missingRequired } from '../../domain/drafts/export';
import type { RecordChange } from '../../domain/evidence/changes';
import type { ObligationView } from '../../domain/obligations/view';
import {
  NotFoundError,
  PermissionError,
  RuleError,
  ValidationError,
  type AppError,
} from '../../platform/errors';
import { requestable } from './approvalRequest';
import { earlierEdition, missingMessage, onCurrentEdition, type Notice } from './noticeFile';

// The approval gate of a notice (F6): who must approve which version, and the
// checks an approval passes before it is written as evidence.

/** What an approval is checked against: the notice and everything recorded on it. */
export interface ApprovalSubject extends Notice {
  /** The notice's saved versions, oldest first. */
  readonly versions: readonly DraftVersion[];
  /** Every approval on the incident. */
  readonly approvals: readonly DraftApproval[];
  /** Every approval taken back on the incident (F6.2 R1). */
  readonly withdrawals: readonly ApprovalWithdrawal[];
  /** Every request for approval on the incident (F6.2 R2). */
  readonly requests: readonly ApprovalRequestRecord[];
  /**
   * True for Clockwork's demo data that is not a drill: four-eyes may be
   * waived there, and the approval says so (ADR-52).
   */
  readonly demo: boolean;
}

const NO_WAIVER =
  "Four-eyes can be waived only on Clockwork's demo data. A real incident or a drill needs a second person to approve.";

const STALE = 'Someone saved a newer version of this notice. Review it, then approve that version.';
const NOT_REVIEWED =
  'This version is not the text you reviewed. Reopen the notice and review it again.';

function refusalError(refusal: ApprovalRefusal, role: Role): AppError {
  const label = ROLE_LABELS[role];
  switch (refusal) {
    case 'not_required':
      return new ValidationError(`This notice does not need approval as ${label}.`);
    case 'role_done':
      return new ValidationError(`This version is already approved as ${label}.`);
    case 'no_role':
      return new PermissionError();
    case 'four_eyes':
      return new RuleError(
        'You wrote part of this text, so someone else must approve it (four-eyes).',
      );
    case 'already_approved':
      return new RuleError(
        'You already approved this version in another role. A second role needs a second person.',
      );
  }
}

/** Who must approve the notice, who has, and what this caller may do now (F6 A8). */
export function approvalView(
  subject: ApprovalSubject,
  approver: string,
  held: readonly Role[],
  now: string,
): ApprovalView {
  const key = subject.obligation.key;
  const latest = subject.versions.at(-1);
  const requested = subject.requests.findLast((r) => r.obligationKey === key);
  return {
    ...approvalState(subject, approver, held),
    withdrawals: subject.withdrawals
      .filter((w) => w.obligationKey === key)
      .map(({ version, role, by, at, reason }) => ({ version, role, by, at, reason })),
    requested: requested
      ? {
          version: requested.version,
          by: requested.by,
          at: requested.at,
          mentioned: [...requested.mentioned],
          notified: requested.notified,
        }
      : null,
    canRequest: latest !== undefined && 'version' in requestable(subject, latest.version, now),
  };
}

/** The approval core of the view: roles, approvals, and what the caller may do. */
function approvalState(subject: ApprovalSubject, approver: string, held: readonly Role[]) {
  const required = subject.obligation.approvals;
  const approvals = subject.approvals
    .filter((a) => a.obligationKey === subject.obligation.key)
    .map(({ version, role, by, at, comment, fourEyesWaived }) => ({
      version,
      role,
      by,
      at,
      comment,
      ...(fourEyesWaived && { fourEyesWaived }),
    }));
  const latest = subject.versions.at(-1);
  const status = (
    blocked: ApprovalView['blocked'],
    canApproveAs: readonly Role[] = [],
    demoWaiver: readonly Role[] = [],
  ) => ({
    required: [...required],
    approvals,
    canApproveAs: [...canApproveAs],
    demoWaiver: [...demoWaiver],
    blocked,
  });
  if (required.length === 0) return status('not_required');
  if (!latest) return status('not_saved');
  const attempt = {
    required,
    held,
    approvals: subject.approvals,
    versions: subject.versions,
    version: latest,
    approver,
  };
  const options = approvalOptions(attempt);
  if (options.blocked === 'done') return status('done');
  if (!onCurrentEdition(subject, latest)) return status('earlier_edition');
  if (missingRequired(subject.template, subject.report, latest.fields).length > 0) {
    return status('missing_required');
  }
  return status(options.blocked, options.canApproveAs, subject.demo ? waivableRoles(attempt) : []);
}

/** Whether the notice's latest version has every approval its rule requires (F6 A8). */
export function approvalStatus(
  obligation: ObligationView,
  latest: DraftVersion | null,
  approvals: readonly DraftApproval[],
): 'not_required' | 'awaiting' | 'approved' {
  if (obligation.approvals.length === 0) return 'not_required';
  const missing = missingApprovals(
    obligation.approvals,
    approvals,
    obligation.key,
    latest?.version ?? null,
  );
  return missing.length === 0 ? 'approved' : 'awaiting';
}

/** The approval as evidence, once every check passes (F6 A1–A4). */
export function approvalChange(
  subject: ApprovalSubject,
  approver: string,
  held: readonly Role[],
  input: InputOf<'v1.drafts.approve'>,
  stamp: { readonly id: string; readonly at: string },
): RecordChange {
  const version = subject.versions.find((v) => v.version === input.version);
  if (!version) throw new NotFoundError('This version of the notice does not exist.');
  if (subject.versions.at(-1) !== version) throw new RuleError(STALE);
  if (version.contentHash !== input.contentHash) throw new ValidationError(NOT_REVIEWED);
  const waive = input.waiveFourEyes === true;
  if (waive && !subject.demo) throw new ValidationError(NO_WAIVER);
  const attempt = {
    required: subject.obligation.approvals,
    held,
    approvals: subject.approvals,
    versions: subject.versions,
    version,
    approver,
    role: input.role,
  };
  const refusal = approvalRefusal({ ...attempt, waiveFourEyes: waive });
  if (refusal) throw refusalError(refusal, input.role);
  // Recorded only when four-eyes would have refused: the record says what was waived.
  const waived = waive && approvalRefusal(attempt) !== null;
  // What the approver reviewed is shown on the current form; the text must be on it too.
  if (!onCurrentEdition(subject, version)) throw new RuleError(earlierEdition('approve'));
  const missing = missingRequired(subject.template, subject.report, version.fields);
  if (missing.length > 0) throw new RuleError(missingMessage(missing, 'before approval'));
  return {
    kind: 'draft_approved',
    approval: {
      id: stamp.id,
      obligationKey: version.obligationKey,
      version: version.version,
      contentHash: version.contentHash,
      role: input.role,
      by: approver,
      at: stamp.at,
      comment: input.comment,
      ...(waived && { fourEyesWaived: 'demo' as const }),
    },
  };
}

/**
 * The caller's own standing approval of a version, taken back with a reason
 * (F6.2 R1). Refused once the notice is filed: the approval is then part of
 * what was filed.
 */
export function withdrawalChange(
  subject: ApprovalSubject,
  approver: string,
  input: InputOf<'v1.drafts.withdrawApproval'>,
  stamp: { readonly id: string; readonly at: string },
): RecordChange {
  const { obligation } = subject;
  if (obligation.state === 'submitted') {
    throw new RuleError(
      'This notice is already recorded as filed, and its approvals are part of what was filed.',
    );
  }
  // An approval of a replaced version no longer applies, so there is nothing to take back.
  if (subject.versions.at(-1)?.version !== input.version) {
    throw new RuleError(
      'This approval is of an earlier version, which a newer one has replaced; it no longer applies.',
    );
  }
  const given = subject.approvals.find(
    (a) =>
      a.obligationKey === obligation.key &&
      a.version === input.version &&
      a.role === input.role &&
      a.by === approver,
  );
  if (!given) {
    throw new NotFoundError(
      `You have no approval of version ${String(input.version)} as ${ROLE_LABELS[input.role]} to withdraw.`,
    );
  }
  return {
    kind: 'draft_approval_withdrawn',
    withdrawal: {
      id: stamp.id,
      approvalId: given.id,
      obligationKey: obligation.key,
      version: given.version,
      role: given.role,
      by: approver,
      at: stamp.at,
      reason: input.reason,
    },
  };
}
