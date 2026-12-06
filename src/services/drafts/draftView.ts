import type { DraftFieldView, DraftsView, ProposalView } from '@clockwork/shared';
import {
  DRAFT_SOURCES,
  isDraftSourcePath,
  type DraftSourcePath,
  type Template,
  type TemplateReport,
} from '@clockwork/shared/rules';
import type { ComposerField } from '../../domain/drafts/compose';
import type { DraftValue, DraftVersion } from '../../domain/drafts/draft';
import { isProposable } from '../../domain/drafts/proposals';
import { scanForRedaction } from '../../domain/drafts/redaction';

const sourceView = (path: string) =>
  isDraftSourcePath(path)
    ? [{ path, label: DRAFT_SOURCES[path].label, supplyAt: DRAFT_SOURCES[path].supplyAt }]
    : [];

/** A value as the contract carries it: a list becomes a plain array. */
export function wireValue(value: DraftValue | null): DraftFieldView['value'] {
  return typeof value === 'object' && value !== null ? [...value] : value;
}

/** A composed field as the Drafts tab shows it, with the law's words and what to check. */
function fieldView(
  field: ComposerField,
  sources: ReadonlyMap<DraftSourcePath, DraftValue>,
  proposal: ProposalView | undefined,
): DraftFieldView {
  const { definition } = field;
  const text = typeof field.value === 'string' ? field.value : null;
  return {
    id: definition.id,
    label: definition.label,
    description: definition.description,
    type: definition.type,
    ...(definition.choices && { choices: definition.choices.map((c) => ({ ...c })) }),
    contact: definition.contact ?? false,
    guidance: definition.fill.kind === 'person' ? (definition.fill.guidance ?? null) : null,
    required: field.required,
    condition: field.condition,
    value: wireValue(field.value),
    origin: field.origin,
    sources: field.sources.flatMap(sourceView),
    missing: field.missing.flatMap(sourceView),
    lookAt: field.lookAt.flatMap((path) =>
      sourceView(path).map((s) => ({ ...s, value: wireValue(sources.get(path) ?? null) })),
    ),
    changedSince: field.changedSince && { fresh: wireValue(field.changedSince.fresh) },
    findings:
      text === null
        ? []
        : scanForRedaction(text, { contact: definition.contact ?? false }).map((f) => ({ ...f })),
    proposable: isProposable(definition),
    ...(proposal && { proposal: { ...proposal, times: [...proposal.times] } }),
  };
}

/** The selected notice: its template, composed fields and versions. */
export function selectedView(args: {
  readonly obligationKey: string;
  readonly template: Template;
  readonly report: TemplateReport;
  readonly fields: readonly ComposerField[];
  readonly sources: ReadonlyMap<DraftSourcePath, DraftValue>;
  readonly versions: readonly DraftVersion[];
  /** Proposals still waiting, by field (F5.3). */
  readonly proposals: ReadonlyMap<string, ProposalView>;
}): NonNullable<DraftsView['selected']> {
  const version = (draft: DraftVersion) => ({
    number: draft.version,
    savedAt: draft.savedAt,
    savedBy: draft.savedBy,
    contentHash: draft.contentHash,
  });
  const latest = args.versions.at(-1);
  const [citation] = args.template.citations;
  return {
    obligationKey: args.obligationKey,
    template: {
      regime: args.template.regime,
      version: args.template.version,
      name: args.template.name,
      report: { id: args.report.id, label: args.report.label },
      citation: { ref: citation.ref, ...(citation.url !== undefined && { url: citation.url }) },
    },
    fields: args.fields.map((field) =>
      fieldView(field, args.sources, args.proposals.get(field.fieldId)),
    ),
    version: latest ? version(latest) : null,
    versions: args.versions.map(version),
  };
}
