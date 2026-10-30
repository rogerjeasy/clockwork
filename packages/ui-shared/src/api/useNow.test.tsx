import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '../platform/PlatformProvider';
import type { Platform } from '../platform/types';
import { createFakePlatform } from '../testing/fakePlatform';
import { useNow } from './useNow';

describe('useNow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshes from the platform clock at the requested interval', () => {
    let clock = 1_000_000;
    const platform: Platform = { ...createFakePlatform(), now: () => clock };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
        {children}
      </PlatformProvider>
    );
    const { result, unmount } = renderHook(() => useNow(5_000), { wrapper });
    expect(result.current).toBe(1_000_000);

    clock += 3_000;
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(result.current).toBe(1_000_000);

    clock += 2_000;
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe(1_005_000);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
