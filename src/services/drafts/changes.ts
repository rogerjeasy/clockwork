import type { DraftFieldView } from '@clockwork/shared';
import type { ComposerField } from '../../domain/drafts/compose';
import type { DraftField } from '../../domain/drafts/draft';
import type { FiledBaseline } from '../../domain/drafts/filedBaseline';
import { diffFields } from '../../domain/drafts/versions';
import { obligationTitle } from '../../domain/obligations/view';
import { wireValue } from './draftView';

/** One field's two values, with what a reader needs to name them. */
export interface FieldDelta {
  readonly fieldId: string;
  readonly label: string;
  /** The field's type, to write an instant as people read one. */
  readonly type: DraftFieldView['type'];
  /** The field's choices, to name a choice code. */
  readonly choices: readonly { readonly code: string; readonly label: string }[];
  readonly before: DraftFieldView['value'];
  readonly after: DraftFieldView['value'];
}

/** What changed in a notice since filed text (F8 `what_changed_since`). Never changes anything. */
export interface NoticeChanges {
  /** The filed text compared with; null when nothing filed names a saved version. */
  readonly since: {
    readonly obligationKey: string;
    readonly title: string;
    readonly version: number;
    readonly submittedAt: string;
  } | null;
  /** The saved version compared; null before the first save, when Clockwork's fill is used. */
  readonly currentVersion: number | null;
  readonly changes: readonly FieldDelta[];
  /** Filled fields whose facts now give another value than the saved version holds. */
  readonly moved: readonly FieldDelta[];
}

const delta = (
  field: ComposerField,
  before: DraftField['value'],
  after: DraftField['value'],
): FieldDelta => ({
  fieldId: field.fieldId,
  label: field.definition.label,
  type: field.definition.type,
  choices: field.definition.choices ?? [],
  before: wireValue(before),
  after: wireValue(after),
});

/** The comparison of a notice's current text with its filed baseline. */
export function noticeChanges(input: {
  readonly fields: readonly ComposerField[];
  readonly baseline: FiledBaseline | null;
  readonly currentVersion: number | null;
}): NoticeChanges {
  const { fields, baseline } = input;
  const current: Record<string, DraftField> = Object.fromEntries(
    fields.map((f) => [f.fieldId, { value: f.value, origin: f.origin, sources: f.sources }]),
  );
  // Field by field, in the template's order (DESIGN.md S5).
  const changes = baseline
    ? fields.flatMap((field) =>
        diffFields(baseline.version.fields, current, [
          { id: field.fieldId, label: field.definition.label },
        ]).map((change) => delta(field, change.before, change.after)),
      )
    : [];
  const moved = fields.flatMap((field) =>
    field.changedSince ? [delta(field, field.value, field.changedSince.fresh)] : [],
  );
  return {
    since: baseline && {
      obligationKey: baseline.obligation.key,
      title: obligationTitle(baseline.obligation),
      version: baseline.version.version,
      submittedAt: baseline.submittedAt,
    },
    currentVersion: input.currentVersion,
    changes,
    moved,
  };
}
