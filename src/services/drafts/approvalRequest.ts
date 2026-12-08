import { ROLE_LABELS, type Role } from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';
import {
  approvalsFor,
  authorsOf,
  missingApprovals,
  type ApprovalRequest,
} from '../../domain/drafts/approvals';
import type { DraftVersion } from '../../domain/drafts/draft';
import { missingRequired } from '../../domain/drafts/export';
import type { RecordChange } from '../../domain/evidence/changes';
import { obligationTitle, type ObligationView } from '../../domain/obligations/view';
import { NotFoundError, RuleError, type AppError } from '../../platform/errors';
import type { CommentBody } from '../../ports/comments';
import type { ApprovalSubject } from './approval';
import { earlierEdition, missingMessage, onCurrentEdition } from './noticeFile';

// Asking for an approval (F6.2 R2–R5): when a notice may be put to its
// approvers, whom to @mention, and the internal comment that does it.

/** Requests for the same version wait this long, so a comment thread is never flooded (R5). */
const COOLDOWN_MS = 10 * 60_000;
/** A comment mentions at most this many people; the rest see it on the incident. */
const MAX_MENTIONS = 10;

/**
 * The version approval can be asked for now, or why not: it must be the
 * latest version, on the current form, complete, still missing an approval,
 * and not asked for in the last 10 minutes.
 */
export function requestable(
  subject: ApprovalSubject,
  versionNumber: number,
  now: string,
): { readonly version: DraftVersion } | { readonly refusal: AppError } {
  const { obligation, versions } = subject;
  const version = versions.find((v) => v.version === versionNumber);
  const refuse = (refusal: AppError) => ({ refusal });
  if (!version) return refuse(new NotFoundError('This version of the notice does not exist.'));
  if (versions.at(-1) !== version) {
    return refuse(
      new RuleError(
        'Someone saved a newer version of this notice. Ask for approval of that version.',
      ),
    );
  }
  const missing = missingApprovals(
    obligation.approvals,
    subject.approvals,
    obligation.key,
    versionNumber,
  );
  if (missing.length === 0) {
    return refuse(new RuleError('This version already has every approval it needs.'));
  }
  if (!onCurrentEdition(subject, version)) return refuse(new RuleError(earlierEdition('approve')));
  const empty = missingRequired(subject.template, subject.report, version.fields);
  if (empty.length > 0) return refuse(new RuleError(missingMessage(empty, 'before approval')));
  // A request whose comment Jira refused asked nobody, so it never holds the next one back.
  const last = subject.requests.findLast(
    (r) => r.obligationKey === obligation.key && r.version === versionNumber && r.notified,
  );
  if (last && toEpochMs(now) - toEpochMs(last.at) < COOLDOWN_MS) {
    return refuse(
      new RuleError(
        'Approval of this version was requested less than 10 minutes ago. Wait before asking again, or reach the approvers directly.',
      ),
    );
  }
  return { version };
}

/**
 * Whom to @mention (R2): holders of a missing role, without the requester,
 * the authors of the text (four-eyes) or anyone who already approved this
 * version (one role per person), at most 10.
 */
export function approversToAsk(
  subject: ApprovalSubject,
  version: DraftVersion,
  holders: readonly string[],
  requester: string,
): string[] {
  const { obligation, versions } = subject;
  const authors = authorsOf({
    required: obligation.approvals,
    approvals: subject.approvals,
    versions,
    version,
  });
  const approved = new Set(
    approvalsFor(subject.approvals, obligation.key, version.version).map((a) => a.by),
  );
  return [...new Set(holders)]
    .filter((id) => id !== requester && !authors.has(id) && !approved.has(id))
    .slice(0, MAX_MENTIONS);
}

/** The request as evidence, recorded before the comment is posted (R4). */
export function requestChange(
  subject: ApprovalSubject,
  versionNumber: number,
  mentioned: readonly string[],
  stamp: { readonly id: string; readonly by: string; readonly at: string },
): Extract<RecordChange, { kind: 'approval_requested' }> {
  const { obligation } = subject;
  return {
    kind: 'approval_requested',
    request: {
      id: stamp.id,
      obligationKey: obligation.key,
      version: versionNumber,
      roles: missingApprovals(
        obligation.approvals,
        subject.approvals,
        obligation.key,
        versionNumber,
      ),
      mentioned,
      by: stamp.by,
      at: stamp.at,
    },
  };
}

/** Who a notice goes to, as a reminder names it: the regulator's short name or the party. */
function recipient(obligation: ObligationView): string {
  const { counterpart } = obligation;
  if (counterpart.kind === 'regulator') return ` to ${counterpart.shortName}`;
  return counterpart.kind === 'party' ? ` to ${counterpart.name}` : '';
}

const DRILL_NOTE =
  'DRILL: this incident is a Clockwork tabletop exercise. Nothing is owed to anyone.';

/** Why nobody is asked, before anything is recorded (R5). */
export function nobodyToAsk(roles: readonly Role[]): RuleError {
  const names = roles.map((role) => ROLE_LABELS[role]).join(' or ');
  return new RuleError(
    `No one else can approve this as ${names} on this project. Until roles are mapped on Apps › Clockwork › Setup, a project administrator who did not write the text approves; ask a Jira admin to add one.`,
  );
}

/**
 * The internal comment (R3): which notice and version, the roles it needs and
 * whom it asks. It never carries draft text, which responders without a draft
 * role would read (ADR-7).
 */
export function requestComment(
  request: ApprovalRequest,
  obligation: ObligationView,
  options: { readonly drill?: boolean } = {},
): CommentBody {
  const roles = request.roles.map((role) => ROLE_LABELS[role]).join(' and ');
  const asked = request.mentioned.flatMap((accountId, i) => [
    ...(i === 0 ? [] : [{ kind: 'text' as const, text: ' ' }]),
    { kind: 'mention' as const, accountId },
  ]);
  return [
    // A drill's comments say so first, so nobody mistakes them for a real notice (F10).
    ...(options.drill === true ? [[{ kind: 'text' as const, text: DRILL_NOTE }]] : []),
    [
      {
        kind: 'text',
        text: `📝 Approval requested: ${obligationTitle(obligation)}${recipient(obligation)}, version ${String(request.version)} of the notice, needs ${roles}. `,
      },
      ...asked,
    ],
    [
      { kind: 'text', text: 'Requested by ' },
      { kind: 'mention', accountId: request.by },
      { kind: 'text', text: '. Open the Clockwork panel’s Drafts tab to review it.' },
    ],
  ];
}
