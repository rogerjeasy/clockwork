import type { RecordChange } from '../evidence/changes';
import type { DraftVersion } from './draft';

/** Every saved draft version, oldest first. */
export function draftsOf(changes: readonly RecordChange[]): DraftVersion[] {
  return changes.flatMap((change) => (change.kind === 'draft' ? [change.draft] : []));
}

/** The latest saved version of an obligation's notice, or null before the first save. */
export function latestDraft(
  drafts: readonly DraftVersion[],
  obligationKey: string,
): DraftVersion | null {
  return drafts.filter((draft) => draft.obligationKey === obligationKey).at(-1) ?? null;
}
