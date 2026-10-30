import { useEffect, useRef } from 'react';
import { usePlatform } from '../platform/PlatformProvider';

export interface LiveUpdates {
  readonly channel: string;
  /** Called with each payload published on the channel; validate it before use. */
  readonly onEvent: (payload: unknown) => void;
  /** Called every `pollMs` while Realtime is unavailable, and every `safetyPollMs` while it is up. */
  readonly onPoll: () => void;
  readonly pollMs: number;
  /** A signal can be lost (a refused publish, a dropped socket), so even a live surface re-checks. */
  readonly safetyPollMs: number;
}

/**
 * Keeps a surface current: Realtime with a slow safety poll when the platform
 * offers it, a faster poll when it does not (ARCHITECTURE.md §13). The latest callbacks are always used, so
 * callers need not memoise them.
 */
export function useLiveUpdates({
  channel,
  onEvent,
  onPoll,
  pollMs,
  safetyPollMs,
}: LiveUpdates): void {
  const platform = usePlatform();
  const latest = useRef({ onEvent, onPoll });
  useEffect(() => {
    latest.current = { onEvent, onPoll };
  });

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const poll = (every: number) => {
      clearInterval(timer);
      timer = setInterval(() => {
        latest.current.onPoll();
      }, every);
    };
    poll(safetyPollMs);
    platform
      .subscribe(channel, (payload) => {
        if (active) latest.current.onEvent(payload);
      })
      .then(
        (unsubscribe) => {
          if (active) stop = unsubscribe;
          else unsubscribe();
        },
        () => {
          if (active) poll(pollMs);
        },
      );
    return () => {
      active = false;
      stop?.();
      clearInterval(timer);
    };
  }, [platform, channel, pollMs, safetyPollMs]);
}
