import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { PlatformProvider } from '../platform/PlatformProvider';
import type { Platform } from '../platform/types';
import { createFakePlatform } from './fakePlatform';

/** Renders UI inside a PlatformProvider backed by a fake platform. */
export function renderWithPlatform(ui: ReactElement, platform: Platform = createFakePlatform()) {
  return render(
    <PlatformProvider platform={platform} context={{ timezone: 'Europe/Paris', locale: 'en-GB' }}>
      {ui}
    </PlatformProvider>,
  );
}
