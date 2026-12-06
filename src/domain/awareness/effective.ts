import type { AwarenessStatement } from './statement';

/**
 * The awareness every clock runs from: the latest statement a person recorded,
 * else the issue's creation (F13, ADR-44). The one place this is decided, so
 * the board, the wall, escalations, the guard, drafts and the portfolio agree.
 */
export function effectiveAwareness(
  createdAt: string,
  records: { readonly awareness?: AwarenessStatement | undefined },
): string {
  return records.awareness?.at ?? createdAt;
}
