import type { Board } from '@clockwork/shared';
import { realSpanMs } from '@clockwork/shared/clock';

/**
 * The real time (epoch ms) a board was evaluated at, for a fake clock to stand
 * still on. A drill's board is evaluated on its virtual timeline (ADR-39), so
 * its real time is earlier than `generatedAt`.
 */
export function boardClock(board: Board): number {
  const at = Date.parse(board.generatedAt);
  if (!board.drill) return at;
  const start = Date.parse(board.drill.startedAt);
  return start + realSpanMs(board.drill, at - start);
}
