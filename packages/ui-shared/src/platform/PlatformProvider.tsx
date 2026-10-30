import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createClient, type Client } from '../api/client';
import type { Platform, PlatformContext } from './types';

interface PlatformValue {
  readonly platform: Platform;
  readonly context: PlatformContext;
  readonly client: Client;
}

const PlatformReactContext = createContext<PlatformValue | null>(null);

export function PlatformProvider(props: {
  platform: Platform;
  context: PlatformContext;
  children: ReactNode;
}) {
  const { platform, context, children } = props;
  const value = useMemo(
    () => ({ platform, context, client: createClient(platform) }),
    [platform, context],
  );
  return <PlatformReactContext.Provider value={value}>{children}</PlatformReactContext.Provider>;
}

function usePlatformValue(): PlatformValue {
  const value = useContext(PlatformReactContext);
  if (value === null) throw new Error('Clockwork UI must render inside <PlatformProvider>.');
  return value;
}

export const usePlatform = (): Platform => usePlatformValue().platform;
export const usePlatformContext = (): PlatformContext => usePlatformValue().context;
export const useClient = (): Client => usePlatformValue().client;
