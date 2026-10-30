import { z } from 'zod';

/**
 * The Realtime channel on which an incident's board announces a change. Forge
 * scopes it to the issue the panel is open on, so the name carries no id.
 */
export const BOARD_CHANNEL = 'clockwork:board:v1';

/**
 * A board-changed signal. It carries no incident data: panels re-fetch the
 * board through the resolver, which checks access as usual. `by` is the account
 * that acted, so its own panel, which already has the new board, can ignore it.
 */
export const boardChangedSchema = z.object({
  type: z.literal('board.changed'),
  by: z.string().min(1).max(128),
});

export type BoardChanged = z.infer<typeof boardChangedSchema>;
