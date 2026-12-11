import type { Board, BoardObligation } from '@clockwork/shared';
import { PANEL_COPY } from '../../copy';

// Shared with the pages across incidents.
export { counterpartName, obligationTitle as titleOf } from '@clockwork/ui-shared';

/** "A, B and C" in the reader's language. */
export function listOf(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}

/** A display name for an account on the board, falling back to the id. */
export function nameOf(board: Board, accountId: string): string {
  return board.people.find((person) => person.accountId === accountId)?.displayName ?? accountId;
}

/** Who acts on the obligation: a named owner, else the owning role. */
export function ownerOf(board: Board, obligation: BoardObligation): string | null {
  if (obligation.ownerAccount !== null) {
    return PANEL_COPY.row.ownerAccount(nameOf(board, obligation.ownerAccount));
  }
  return obligation.ownerRole === null
    ? null
    : PANEL_COPY.row.owner(PANEL_COPY.roles[obligation.ownerRole]);
}

/** A DOM id for an obligation’s row, so the timeline can move focus to it. */
export const rowId = (key: string) => `cw-row-${key.replaceAll(/[^a-zA-Z0-9_-]/g, '-')}`;
