import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '../platform/PlatformProvider';
import type { Platform } from '../platform/types';
import { createFakeChannels, createFakePlatform } from '../testing/fakePlatform';
import { useLiveUpdates } from './useLiveUpdates';

function wrap(platform: Platform) {
  return ({ children }: { children: ReactNode }) => (
    <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
      {children}
    </PlatformProvider>
  );
}

describe('useLiveUpdates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes on what is published, polls slowly as a safety net, and stops on unmount', async () => {
    const channels = createFakeChannels();
    const onEvent = vi.fn();
    const onPoll = vi.fn();
    const { unmount } = renderHook(
      () => {
        useLiveUpdates({ channel: 'c', onEvent, onPoll, pollMs: 60_000, safetyPollMs: 300_000 });
      },
      { wrapper: wrap(createFakePlatform({ channels })) },
    );
    await act(() => Promise.resolve());
    channels.publish('c', { type: 'board.changed', by: 'acc-1' });
    channels.publish('other', { type: 'x' });
    expect(onEvent).toHaveBeenCalledExactlyOnceWith({ type: 'board.changed', by: 'acc-1' });
    // A signal can be lost, so a slow safety poll runs even while subscribed.
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(onPoll).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(180_000);
    });
    expect(onPoll).toHaveBeenCalledTimes(1);
    unmount();
    channels.publish('c', { type: 'board.changed', by: 'acc-2' });
    expect(onEvent).toHaveBeenCalledTimes(1);
  });

  it('polls instead when Realtime is unavailable', async () => {
    const onPoll = vi.fn();
    const { unmount } = renderHook(
      () => {
        useLiveUpdates({
          channel: 'c',
          onEvent: vi.fn(),
          onPoll,
          pollMs: 60_000,
          safetyPollMs: 300_000,
        });
      },
      { wrapper: wrap(createFakePlatform({ channels: 'unavailable' })) },
    );
    await act(() => Promise.resolve());
    act(() => {
      vi.advanceTimersByTime(125_000);
    });
    expect(onPoll).toHaveBeenCalledTimes(2);
    unmount();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onPoll).toHaveBeenCalledTimes(2);
  });

  it('releases a subscription that arrives after unmount', async () => {
    const channels = createFakeChannels();
    const onEvent = vi.fn();
    const { unmount } = renderHook(
      () => {
        useLiveUpdates({
          channel: 'c',
          onEvent,
          onPoll: vi.fn(),
          pollMs: 60_000,
          safetyPollMs: 300_000,
        });
      },
      { wrapper: wrap(createFakePlatform({ channels })) },
    );
    unmount();
    await act(() => Promise.resolve());
    channels.publish('c', { type: 'board.changed', by: 'acc-1' });
    expect(onEvent).not.toHaveBeenCalled();
    expect(channels.listeners('c')).toBe(0);
  });
});
