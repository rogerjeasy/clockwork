import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { PlatformProvider } from '../platform/PlatformProvider';
import type { Platform, PlatformContext } from '../platform/types';
import { createFakePlatform } from './fakePlatform';

/** Renders UI inside a PlatformProvider backed by a fake platform. */
export function renderWithPlatform(
  ui: ReactElement,
  platform: Platform = createFakePlatform(),
  context: Partial<PlatformContext> = {},
) {
  return render(
    <PlatformProvider
      platform={platform}
      context={{ timezone: 'Europe/Paris', locale: 'en-GB', ...context }}
    >
      {ui}
    </PlatformProvider>,
  );
}
