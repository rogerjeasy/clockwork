import '@atlaskit/css-reset';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { PlatformProvider } from './PlatformProvider';
import type { Platform, PlatformContext } from './types';

const FALLBACK_CONTEXT: PlatformContext = { timezone: 'UTC', locale: 'en-GB' };

/**
 * Boots a surface: theme first so tokens exist on the first paint, then the
 * context, then render. A failing theme or context call degrades instead of
 * leaving a blank panel.
 */
export async function startSurface(
  app: ReactNode,
  platform: Platform,
  container: HTMLElement | null = document.getElementById('root'),
) {
  if (container === null) throw new Error('Missing #root element.');
  await platform.enableTheme().catch(() => undefined);
  const context = await platform.getContext().catch(() => FALLBACK_CONTEXT);
  createRoot(container).render(
    <StrictMode>
      <PlatformProvider platform={platform} context={context}>
        {app}
      </PlatformProvider>
    </StrictMode>,
  );
}
