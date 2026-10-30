import type { RecordChange } from '../evidence/changes';
import type { EnteredFact } from './facts';

/** The facts people entered for the checklist, oldest first; the latest for a fact wins. */
export function enteredFactsOf(changes: readonly RecordChange[]): EnteredFact[] {
  return changes.flatMap((change) => (change.kind === 'fact' ? [change.fact] : []));
}
