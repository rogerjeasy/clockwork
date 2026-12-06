import { useLiveView, usePlatformContext } from '@clockwork/ui-shared';
import { useEffect, useState } from 'react';

// Realtime is scoped to one issue (ARCHITECTURE.md §13), so a page across
// incidents refreshes on a timer; countdowns and states move every second anyway.
const REFRESH_MS = 5 * 60_000;

/** The wall, refreshed every five minutes and on demand (F4.4 D9). */
export function useWall() {
  const { accountId, moduleType, projectKey } = usePlatformContext();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setVersion((current) => current + 1);
    }, REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return useLiveView('v1.wall.get', {}, version, {
    cacheScope:
      accountId === undefined ? undefined : `${accountId}|${moduleType ?? ''}|${projectKey ?? ''}`,
  });
}
