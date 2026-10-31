import { ROLE_LABELS, type ApprovalView, type InputOf, type Role } from '@clockwork/shared';
import {
  approvalOptions,
  approvalRefusal,
  missingApprovals,
  type ApprovalRefusal,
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
import { earlierEdition, missingMessage, onCurrentEdition, type Notice } from './noticeFile';

// The approval gate of a notice (F6): who must approve which version, and the
// checks an approval passes before it is written as evidence.

/** What an approval is checked against: the notice and everything recorded on it. */
export interface ApprovalSubject extends Notice {
  /** The notice's saved versions, oldest first. */
  readonly versions: readonly DraftVersion[];
  /** Every approval on the incident. */
  readonly approvals: readonly DraftApproval[];
}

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
): ApprovalView {
  const required = subject.obligation.approvals;
  const approvals = subject.approvals
    .filter((a) => a.obligationKey === subject.obligation.key)
    .map(({ version, role, by, at, comment }) => ({ version, role, by, at, comment }));
  const latest = subject.versions.at(-1);
  const status = (blocked: ApprovalView['blocked'], canApproveAs: readonly Role[] = []) => ({
    required: [...required],
    approvals,
    canApproveAs: [...canApproveAs],
    blocked,
  });
  if (required.length === 0) return status('not_required');
  if (!latest) return status('not_saved');
  const options = approvalOptions({
    required,
    held,
    approvals: subject.approvals,
    versions: subject.versions,
    version: latest,
    approver,
  });
  if (options.blocked === 'done') return status('done');
  if (!onCurrentEdition(subject, latest)) return status('earlier_edition');
  if (missingRequired(subject.template, subject.report, latest.fields).length > 0) {
    return status('missing_required');
  }
  return status(options.blocked, options.canApproveAs);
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
  const refusal = approvalRefusal({
    required: subject.obligation.approvals,
    held,
    approvals: subject.approvals,
    versions: subject.versions,
    version,
    approver,
    role: input.role,
  });
  if (refusal) throw refusalError(refusal, input.role);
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
    },
  };
}
