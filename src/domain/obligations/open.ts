import { boardOrder } from '@clockwork/shared/clock';

// Filed and finished obligations stay listed for one incident, but nothing is left to do.
const CLOSED: ReadonlySet<string> = new Set(['submitted', 'amended', 'not_required']);

/** An obligation as the board, the wall, the agent and the brief order it. */
export type Ordered = Parameters<typeof boardOrder>[0];

/** The obligations still to act on, most urgent first, as the board orders them. */
export function openObligations<T extends Ordered>(obligations: readonly T[]): T[] {
  return obligations.filter((o) => !CLOSED.has(o.state)).toSorted(boardOrder);
}
