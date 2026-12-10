import type { Requirement, Template, TemplateField, TemplateReport } from '@clockwork/shared/rules';
import { isUnanswered, NOTICE_COPY, ROLE_LABELS, type Role } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import type { DraftValue, DraftVersion } from './draft';
import { maskFindings, scanForRedaction } from './redaction';

/** Where and when a notice is exported, for its heading. */
export interface ExportContext {
  readonly issueKey: string;
  readonly obligationTitle: string;
  readonly counterpart: string;
  readonly entityName: string | null;
  /** Who saved the version, as Jira names them; the account id when Jira will not say. */
  readonly savedByName: string;
  /** The regulator's zone, for times; UTC when unknown. */
  readonly zone: string;
  readonly exportedAt: string;
  /** True for a drill's notice (F10): its file says so, so nobody files it for real. */
  readonly drill?: boolean | undefined;
  /** True for a notice from a demo incident (F12): the file says it is not a real filing. */
  readonly demo?: boolean;
  /** The roles the rule requires and the approvals of this version (F6 A6). */
  readonly approval: {
    readonly required: readonly Role[];
    readonly given: readonly {
      readonly role: Role;
      readonly by: string;
      readonly byName: string;
      readonly at: string;
      /** Four-eyes was waived on demo data (ADR-52). */
      readonly fourEyesWaived?: 'demo' | undefined;
    }[];
  };
}

export interface NoticeField {
  readonly id: string;
  readonly label: string;
  readonly type: TemplateField['type'];
  readonly required: Requirement;
  /** The value as exported: unresolved findings masked (F5.2 E3). */
  readonly value: DraftValue | null;
  /** The value in words, for a person reading the PDF. */
  readonly display: string;
  readonly masked: number;
}

/** A saved notice ready to leave Clockwork (F5.2 E5): what the JSON and the PDF are both built from. */
export interface NoticeDocument extends ExportContext {
  readonly title: string;
  readonly regime: string;
  readonly templateVersion: string;
  readonly report: { readonly id: string; readonly label: string };
  readonly citation: { readonly ref: string; readonly url?: string | undefined };
  readonly version: number;
  readonly contentHash: string;
  readonly savedBy: string;
  readonly savedAt: string;
  readonly fields: readonly NoticeField[];
  readonly masked: number;
  /** Mandatory fields with no value: export waits for them (F5.2 E4). */
  readonly missingRequired: readonly string[];
  /** Who approved this version and who still must, in words (F6 A6). */
  readonly approvalLines: readonly string[];
}

const EMPTY = NOTICE_COPY.empty;
const LABELLED: ReadonlySet<TemplateField['type']> = new Set([
  'choice',
  'multi_choice',
  'boolean',
  'datetime',
]);

function display(field: TemplateField, value: DraftValue | null, zone: string): string {
  if (value === null) return EMPTY;
  const label = (code: string) => field.choices?.find((c) => c.code === code)?.label ?? code;
  if (typeof value === 'boolean') return value ? NOTICE_COPY.yes : NOTICE_COPY.no;
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') {
    if (value.length === 0) return EMPTY;
    return field.type === 'multi_choice' ? value.map(label).join('; ') : value.join(', ');
  }
  if (field.type === 'datetime') return formatDual(value, zone);
  if (field.type === 'choice') return label(value);
  return value;
}

/** A text value with its unresolved findings masked, and how many there were. */
function masked(field: TemplateField, value: DraftValue | null) {
  if (typeof value !== 'string') return { value, masked: 0 };
  const findings = scanForRedaction(value, { contact: field.contact ?? false });
  return { value: maskFindings(value, findings), masked: findings.length };
}

/**
 * The report's mandatory fields with no answer, in the form's order: export
 * and approval both wait for them (F5.2 E4, F6 A4).
 */
export function missingRequired(
  template: Template,
  report: TemplateReport,
  fields: DraftVersion['fields'],
): string[] {
  const mandatory = new Set(
    report.fields.filter((e) => e.required === 'mandatory').map((e) => e.field),
  );
  return template.fields
    .filter((f) => mandatory.has(f.id) && isUnanswered(fields[f.id]?.value ?? null))
    .map((f) => f.id);
}

function approvalLines({ approval, zone }: ExportContext): string[] {
  if (approval.required.length === 0) return [NOTICE_COPY.noApproval];
  const given = approval.given.map((a) =>
    (a.fourEyesWaived ? NOTICE_COPY.approvedByWaived : NOTICE_COPY.approvedBy)(
      a.byName,
      ROLE_LABELS[a.role],
      formatDual(a.at, zone),
    ),
  );
  const open = approval.required.filter((role) => !approval.given.some((a) => a.role === role));
  return open.length === 0
    ? given
    : [...given, NOTICE_COPY.awaitingApproval(open.map((role) => ROLE_LABELS[role]).join(', '))];
}

/**
 * The export model of one saved version (F5.2 E3–E5): every field of the
 * report in the form's order, values masked where something was flagged, in
 * words for a person, with what is still required. Pure.
 */
export function noticeDocument(input: {
  readonly template: Template;
  readonly report: TemplateReport;
  readonly version: DraftVersion;
  readonly context: ExportContext;
}): NoticeDocument {
  const { template, report, version, context } = input;
  const entries = new Map(report.fields.map((entry) => [entry.field, entry]));
  const fields = template.fields.flatMap((field): NoticeField[] => {
    const entry = entries.get(field.id);
    if (!entry) return [];
    const safe = masked(field, version.fields[field.id]?.value ?? null);
    return [
      {
        id: field.id,
        label: field.label,
        type: field.type,
        required: entry.required,
        value: safe.value,
        display: display(field, safe.value, context.zone),
        masked: safe.masked,
      },
    ];
  });
  const [citation] = template.citations;
  return {
    ...context,
    title: context.drill === true ? `DRILL · ${template.name}` : template.name,
    regime: template.regime,
    // The edition the text was saved on, which the content hash covers.
    templateVersion: version.template.version,
    report: { id: report.id, label: report.label },
    citation: { ref: citation.ref, url: citation.url },
    version: version.version,
    contentHash: version.contentHash,
    savedBy: version.savedBy,
    savedAt: version.savedAt,
    fields,
    masked: fields.reduce((sum, f) => sum + f.masked, 0),
    // Masking leaves a note of what was removed, so it never empties a field.
    missingRequired: missingRequired(template, report, version.fields),
    approvalLines: approvalLines(context),
  };
}

/** The notice as structured JSON, field by field as the form asks (F5.2 E5). */
export function noticeJson(doc: NoticeDocument) {
  return {
    format: 'clockwork.notice.v1',
    ...(doc.drill === true && { drill: true }),
    ...(doc.demo === true && { demo: NOTICE_COPY.demo }),
    template: { regime: doc.regime, version: doc.templateVersion, report: doc.report.id },
    incident: doc.issueKey,
    obligation: doc.obligationTitle,
    recipient: doc.counterpart,
    entity: doc.entityName,
    version: doc.version,
    contentHash: doc.contentHash,
    savedAt: doc.savedAt,
    exportedAt: doc.exportedAt,
    masked: doc.masked,
    approvalsRequired: doc.approval.required,
    approvals: doc.approval.given,
    fields: doc.fields.map((f) => ({
      id: f.id,
      label: f.label,
      required: f.required,
      value: f.value,
      // A choice is a code, a time an instant: the label is what the form shows.
      ...(f.value !== null && LABELLED.has(f.type) && { valueLabel: f.display }),
    })),
  };
}
