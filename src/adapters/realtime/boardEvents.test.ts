import { BOARD_CHANNEL } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { createBoardEvents, type Publish } from './boardEvents';

function setup(publish: Publish) {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return { events: createBoardEvents({ publish, logger }), logger };
}

describe('BoardEvents.boardChanged', () => {
  it('publishes a signal without incident data on the board channel', async () => {
    const publish = vi.fn<Publish>(() => Promise.resolve({ eventId: 'e1', errors: [] }));
    const { events, logger } = setup(publish);
    await events.boardChanged('acc-tomasz');
    expect(publish).toHaveBeenCalledWith(BOARD_CHANNEL, {
      type: 'board.changed',
      by: 'acc-tomasz',
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('logs a refused publish instead of failing the action', async () => {
    const { events, logger } = setup(() =>
      Promise.resolve({ eventId: null, errors: [{ message: 'RATE_LIMIT_EXCEEDED' }] }),
    );
    await expect(events.boardChanged('acc-tomasz')).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith('realtime.publish_failed', {
      component: 'realtime',
      outcome: 'refused',
    });
  });

  it('logs a publish that throws instead of failing the action', async () => {
    const { events, logger } = setup(() => Promise.reject(new TypeError('no runtime')));
    await expect(events.boardChanged('acc-tomasz')).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith('realtime.publish_failed', {
      component: 'realtime',
      outcome: 'error',
      errorName: 'TypeError',
    });
  });
});
