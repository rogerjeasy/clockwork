import { realEpochMs, virtualEpochMs, type DrillTimeline } from '@clockwork/shared/clock';
import { useMemo, type ReactNode } from 'react';
import { PlatformProvider, usePlatform, usePlatformContext } from '../platform/PlatformProvider';
import type { Platform } from '../platform/types';

// A gap this small between the device and the server is mostly network
// latency; correcting it would show more time left than there is.
const SKEW_MS = 2_000;

/**
 * Runs everything inside on a drill's virtual clock (F10, ADR-39): `now()`,
 * and so `useNow` and every countdown, reads virtual time, as the server's
 * evaluation does. Outside a drill it changes nothing.
 *
 * A device clock that is off is off `compression` times over on the drill's
 * clock, so it is corrected in real time, before compressing, from when the
 * server evaluated the board (`generatedAt`, a virtual instant).
 */
export function DrillTime(props: {
  readonly drill: DrillTimeline | undefined;
  readonly generatedAt?: string | undefined;
  readonly children: ReactNode;
}) {
  const platform = usePlatform();
  const context = usePlatformContext();
  const { startedAt, compression, stopsAt } = props.drill ?? {};
  const { generatedAt } = props;
  const drilled = useMemo((): Platform | null => {
    if (startedAt === undefined || compression === undefined || stopsAt === undefined) return null;
    const timeline = { startedAt, compression, stopsAt };
    const served =
      generatedAt === undefined ? null : realEpochMs(timeline, Date.parse(generatedAt));
    const offset = served === null ? 0 : served - platform.now();
    const skew = Math.abs(offset) > SKEW_MS ? offset : 0;
    return { ...platform, now: () => virtualEpochMs(timeline, platform.now() + skew) };
  }, [platform, startedAt, compression, stopsAt, generatedAt]);
  if (drilled === null) return props.children;
  return (
    <PlatformProvider platform={drilled} context={context}>
      {props.children}
    </PlatformProvider>
  );
}
