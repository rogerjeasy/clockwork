import type { Board, BoardObligation, Counterpart } from '@clockwork/shared';
import { PANEL_COPY } from '../../copy';

/** Who the obligation is owed to, in a few words. */
export function counterpartName(counterpart: Counterpart): string {
  switch (counterpart.kind) {
    case 'regulator':
      return counterpart.shortName;
    case 'party':
      return counterpart.name;
    case 'missing_regulator':
      return PANEL_COPY.row.missingRegulator;
  }
}

/** The regime and obligation, e.g. `DORA · Initial notification`. */
export function titleOf(obligation: BoardObligation): string {
  return `${obligation.regime.shortName} · ${obligation.label}`;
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

/** A DOM id for an obligation's row, so the runway can move focus to it. */
export const rowId = (key: string) => `cw-row-${key.replaceAll(/[^a-zA-Z0-9_-]/g, '-')}`;
