import { virtualEpochMs, type DrillTimeline } from '@clockwork/shared/clock';
import { useMemo, type ReactNode } from 'react';
import { PlatformProvider, usePlatform, usePlatformContext } from '../platform/PlatformProvider';
import type { Platform } from '../platform/types';

/**
 * Runs everything inside on a drill's virtual clock (F10, ADR-39): `now()`,
 * and so `useNow` and every countdown, reads virtual time, as the server's
 * evaluation does. Outside a drill it changes nothing.
 */
export function DrillTime(props: {
  readonly drill: DrillTimeline | undefined;
  readonly children: ReactNode;
}) {
  const platform = usePlatform();
  const context = usePlatformContext();
  const { startedAt, compression, stopsAt } = props.drill ?? {};
  const drilled = useMemo((): Platform | null => {
    if (startedAt === undefined || compression === undefined || stopsAt === undefined) return null;
    const timeline = { startedAt, compression, stopsAt };
    return { ...platform, now: () => virtualEpochMs(timeline, platform.now()) };
  }, [platform, startedAt, compression, stopsAt]);
  if (drilled === null) return props.children;
  return (
    <PlatformProvider platform={drilled} context={context}>
      {props.children}
    </PlatformProvider>
  );
}
