import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '../platform/PlatformProvider';
import { createFakePlatform } from '../testing/fakePlatform';
import { BOARDS } from '../testing';
import { useQuery } from './useQuery';

const SUMMARY = BOARDS.missingProfile;

describe('useQuery', () => {
  it('starts loading, then succeeds', async () => {
    const platform = createFakePlatform({
      handlers: { 'v1.clocks.getBoard': () => ({ ok: true, data: SUMMARY }) },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
        {children}
      </PlatformProvider>
    );
    const { result } = renderHook(() => useQuery('v1.clocks.getBoard', {}), { wrapper });
    expect(result.current.status).toBe('loading');
    await waitFor(() => {
      expect(result.current).toMatchObject({ status: 'success', data: SUMMARY });
    });
  });

  it('reports errors and loads again on retry', async () => {
    const handler = vi
      .fn()
      .mockReturnValueOnce({
        ok: false,
        error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Down', retryable: true, requestId: 'r1' },
      })
      .mockReturnValueOnce({ ok: true, data: SUMMARY });
    const platform = createFakePlatform({ handlers: { 'v1.clocks.getBoard': handler } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
        {children}
      </PlatformProvider>
    );
    const { result } = renderHook(() => useQuery('v1.clocks.getBoard', {}), { wrapper });
    await waitFor(() => {
      expect(result.current).toMatchObject({
        status: 'error',
        error: { code: 'UPSTREAM_UNAVAILABLE' },
      });
    });
    act(() => {
      result.current.retry();
    });
    expect(result.current.status).toBe('loading');
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });
  });
});
