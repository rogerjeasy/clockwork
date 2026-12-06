import type { NoticeFormat } from '@clockwork/shared';

/** A field's value: text, a number, yes/no, or a list of choices or countries. */
export type DraftValue = string | number | boolean | readonly string[];

/**
 * Where a field's value came from (F5 D5): `filled` from a fact or a
 * computation, `edited` when a person changed a filled value, `person` when only
 * a person can write it, `missing` when nothing is known yet.
 */
export type FieldOrigin = 'filled' | 'edited' | 'person' | 'missing';

export interface DraftField {
  readonly value: DraftValue | null;
  readonly origin: FieldOrigin;
  /** The draft sources the value was filled from, e.g. `impact.memberStates`. */
  readonly sources: readonly string[];
}

/** One saved version of a notice, stored as a `draft.saved` evidence event (F5 D4). */
export interface DraftVersion {
  readonly id: string;
  readonly obligationKey: string;
  /** 1 for the first version of this obligation's notice, then one more per save. */
  readonly version: number;
  readonly template: { readonly id: string; readonly version: string; readonly report: string };
  /** Keyed by the template's field id. */
  readonly fields: Readonly<Record<string, DraftField>>;
  /** sha256 of the canonical field values: what an approval binds to (F6). */
  readonly contentHash: string;
  readonly savedBy: string;
  readonly savedAt: string;
  /** Proposals (F5.3) a person took into this version; absent when none. */
  readonly accepted?: readonly string[] | undefined;
}

/** A saved version taken out of Clockwork as a file, stored as a `draft.exported` evidence event (F5.2 E2). */
export interface DraftExport {
  readonly id: string;
  readonly obligationKey: string;
  readonly version: number;
  readonly contentHash: string;
  readonly format: NoticeFormat;
  /** Flagged details masked in the file (F5.2 E3). */
  readonly masked: number;
  readonly by: string;
  readonly at: string;
}
