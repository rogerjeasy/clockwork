import { canonicalJson, type Hasher } from '../evidence/chain';
import type { DraftField, DraftValue, DraftVersion } from './draft';

type Fields = Readonly<Record<string, DraftField>>;

const valueOf = (fields: Fields, id: string): DraftValue | null => fields[id]?.value ?? null;

/**
 * The hash a notice's approval binds to (F5 D4, F6): which notice, which form
 * and version, and its field values in canonical form. Where a value came from
 * or the order fields were saved in never changes it; anything it says does.
 */
export function contentHash(
  notice: Pick<DraftVersion, 'obligationKey' | 'template'>,
  fields: Fields,
  sha256: Hasher,
): string {
  const values = Object.fromEntries(Object.entries(fields).map(([id, f]) => [id, f.value]));
  return sha256(
    canonicalJson({ obligationKey: notice.obligationKey, template: notice.template, values }),
  );
}

export interface FieldChange {
  readonly fieldId: string;
  readonly label: string;
  readonly before: DraftValue | null;
  readonly after: DraftValue | null;
}

/** The fields whose values differ, in the template's order (DESIGN.md S5: diff field by field). */
export function diffFields(
  before: Fields,
  after: Fields,
  fields: readonly { readonly id: string; readonly label: string }[],
): FieldChange[] {
  return fields.flatMap(({ id, label }): FieldChange[] => {
    const a = valueOf(before, id);
    const b = valueOf(after, id);
    return canonicalJson(a) === canonicalJson(b)
      ? []
      : [{ fieldId: id, label, before: a, after: b }];
  });
}
