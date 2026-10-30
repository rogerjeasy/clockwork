import { BOARD_CHANNEL, type BoardChanged } from '@clockwork/shared';
import type { Logger } from '../../platform/logger';
import type { BoardEventsPort } from '../../ports/boardEvents';

/** `publish` from `@forge/realtime`: it reports refusals in `errors` rather than throwing. */
export type Publish = (
  channel: string,
  payload: BoardChanged,
) => Promise<{ readonly eventId?: unknown; readonly errors?: unknown }>;

export interface BoardEventsDeps {
  readonly publish: Publish;
  readonly logger: Logger;
}

/**
 * Realtime board signals. Forge accepts a publish only from a function the
 * frontend invoked, scoped to the same issue, so only resolvers publish. Panels
 * also run a slow safety poll, so a lost signal is caught within minutes.
 */
export function createBoardEvents(deps: BoardEventsDeps): BoardEventsPort {
  return {
    async boardChanged(by) {
      try {
        const result = await deps.publish(BOARD_CHANNEL, { type: 'board.changed', by });
        if (Array.isArray(result.errors) && result.errors.length > 0) {
          deps.logger.warn('realtime.publish_failed', {
            component: 'realtime',
            outcome: 'refused',
          });
        }
      } catch (error) {
        deps.logger.warn('realtime.publish_failed', {
          component: 'realtime',
          outcome: 'error',
          errorName: error instanceof Error ? error.name : 'unknown',
        });
      }
    },
  };
}
