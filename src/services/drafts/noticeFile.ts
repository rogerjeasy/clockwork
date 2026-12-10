import type { NoticeFormat, OutputOf } from '@clockwork/shared';
import type { EntityProfile, Template, TemplateReport } from '@clockwork/shared/rules';
import type { DraftApproval } from '../../domain/drafts/approvals';
import type { DraftVersion } from '../../domain/drafts/draft';
import { noticeDocument, noticeJson, type NoticeDocument } from '../../domain/drafts/export';
import {
  counterpartName,
  obligationTitle,
  type ObligationView,
} from '../../domain/obligations/view';
import { NotFoundError, RuleError } from '../../platform/errors';
import type { NoticeRendererPort } from '../../ports/noticeRenderer';
import { approvalsFor } from '../../domain/drafts/approvals';

/** An obligation's notice, checked: it exists, the caller may draft it, Clockwork has its form. */
export interface Notice {
  readonly profile: EntityProfile;
  readonly obligation: ObligationView;
  readonly template: Template;
  readonly report: TemplateReport;
}

/** What an export reads from the incident besides the notice. */
interface ExportSnapshot {
  readonly issue: { readonly key: string };
  readonly now: string;
  /** A drill's notices are marked as such (F10). */
  readonly records?: { readonly drill?: unknown };
  readonly drafts: readonly DraftVersion[];
  readonly approvals: readonly DraftApproval[];
  readonly demo?: boolean;
}

/** Why a version saved on an earlier edition of the form cannot be exported or approved yet. */
export const earlierEdition = (then: 'export' | 'approve') =>
  `This version was saved on an earlier edition of the form. Refill from facts to save it on the current one, check it, then ${then}.`;

/**
 * Whether a version was saved on the notice's current form: its labels,
 * choices and required fields all come from the template, so a file or an
 * approval of it must use the edition its text was written for.
 */
export function onCurrentEdition(notice: Notice, version: DraftVersion): boolean {
  return (
    version.template.version === notice.template.version &&
    version.template.report === notice.report.id
  );
}

/** Names the first required fields still empty, so the person knows where to go. */
export function missingMessage(ids: readonly string[], before: 'to export' | 'before approval') {
  const shown = ids.slice(0, 5).join(', ');
  const more = ids.length > 5 ? ` and ${String(ids.length - 5)} more` : '';
  return `Complete the required fields ${before}: ${shown}${more}.`;
}

/** The saved version asked for, with its notice: it exists and is on the current form (F5.2 E1). */
export function exportable(notice: Notice, snapshot: ExportSnapshot, versionNumber: number) {
  const version = snapshot.drafts.find(
    (d) => d.obligationKey === notice.obligation.key && d.version === versionNumber,
  );
  if (!version) throw new NotFoundError('This version of the notice does not exist.');
  if (!onCurrentEdition(notice, version)) throw new RuleError(earlierEdition('export'));
  return { notice, version };
}

/** The export model of a saved version, refused while a required field is empty (F5.2 E4). */
export function exportDocument(
  snapshot: ExportSnapshot,
  found: ReturnType<typeof exportable>,
  nameOf: (accountId: string) => string,
): NoticeDocument {
  const doc = savedDocument(snapshot, found, nameOf);
  if (doc.missingRequired.length > 0) {
    throw new RuleError(missingMessage(doc.missingRequired, 'to export'));
  }
  return doc;
}

/**
 * The export model of a saved version as it stands, gaps included: a version
 * already filed is evidence as it was, so the evidence pack never refuses it (F7 P2).
 */
export function savedDocument(
  snapshot: ExportSnapshot,
  { notice, version }: ReturnType<typeof exportable>,
  nameOf: (accountId: string) => string,
): NoticeDocument {
  const { obligation } = notice;
  return noticeDocument({
    template: notice.template,
    report: notice.report,
    version,
    context: {
      issueKey: snapshot.issue.key,
      obligationTitle: obligationTitle(obligation),
      counterpart: counterpartName(obligation),
      entityName: notice.profile.entities.find((e) => e.id === obligation.entityId)?.name ?? null,
      savedByName: nameOf(version.savedBy),
      approval: {
        required: obligation.approvals,
        given: approvalsFor(snapshot.approvals, version.obligationKey, version.version).map(
          ({ role, by, at, fourEyesWaived }) => ({
            role,
            by,
            byName: nameOf(by),
            at,
            ...(fourEyesWaived && { fourEyesWaived }),
          }),
        ),
      },
      zone: obligation.counterpart.kind === 'regulator' ? obligation.counterpart.zone : 'UTC',
      exportedAt: snapshot.now,
      ...(snapshot.records?.drill !== undefined && { drill: true }),
      demo: snapshot.demo === true,
    },
  });
}

const MEDIA_TYPE = {
  pdf: 'application/pdf',
  json: 'application/json',
} as const satisfies Record<NoticeFormat, string>;

/** A notice as the file a person downloads (F5.2 E5, E6), named so a folder of them sorts by incident. */
export async function noticeFile(
  doc: NoticeDocument,
  format: NoticeFormat,
  renderer: NoticeRendererPort,
): Promise<OutputOf<'v1.drafts.export'>> {
  const { filename, file } = await noticeBytes(doc, format, renderer);
  return {
    filename,
    mediaType: MEDIA_TYPE[format],
    base64: Buffer.from(file.bytes).toString('base64'),
    masked: doc.masked,
    approximated: file.approximated,
  };
}

/** A notice's file name and bytes, as a download and inside an evidence pack. */
export async function noticeBytes(
  doc: NoticeDocument,
  format: NoticeFormat,
  renderer: NoticeRendererPort,
) {
  const filename = `${doc.issueKey}-${doc.regime}-${doc.report.id}-v${String(doc.version)}.${format}`;
  const file =
    format === 'pdf'
      ? await renderer.pdf(doc)
      : {
          bytes: new TextEncoder().encode(`${JSON.stringify(noticeJson(doc), null, 2)}\n`),
          approximated: false,
        };
  return { filename, file };
}
