import { useEffect, useState } from 'react';
import { usePlatform } from './PlatformProvider';

/**
 * The subpage route this surface shows, following Jira's sidebar; null until
 * the host has said, so a page never flashes the wrong subpage first.
 */
export function useRoute(): string | null {
  const platform = usePlatform();
  const [route, setRoute] = useState<string | null>(null);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let active = true;
    void platform
      .watchRoute((next) => {
        if (active) setRoute(next);
      })
      .then(
        (unlisten) => {
          if (active) stop = unlisten;
          else unlisten();
        },
        // Without a history (an older host), the page itself is shown.
        () => {
          if (active) setRoute('');
        },
      );
    return () => {
      active = false;
      stop?.();
    };
  }, [platform]);
  return route;
}
