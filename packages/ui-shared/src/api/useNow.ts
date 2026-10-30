import { useEffect, useState } from 'react';
import { usePlatform } from '../platform/PlatformProvider';

const subscribers = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | undefined;

// One shared interval for the whole surface, however many timestamps or countdowns render.
function subscribe(onTick: () => void): () => void {
  subscribers.add(onTick);
  ticker ??= setInterval(() => {
    for (const notify of subscribers) notify();
  }, 1000);
  return () => {
    subscribers.delete(onTick);
    if (subscribers.size === 0 && ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };
}

/** Current time in epoch ms from the platform, refreshed every `everyMs` (default one minute). */
export function useNow(everyMs = 60_000): number {
  const platform = usePlatform();
  const [now, setNow] = useState(() => platform.now());
  useEffect(() => {
    let last = platform.now();
    return subscribe(() => {
      const current = platform.now();
      if (current - last >= everyMs) {
        last = current;
        setNow(current);
      }
    });
  }, [platform, everyMs]);
  return now;
}
