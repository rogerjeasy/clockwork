import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '../platform/PlatformProvider';
import { createFakePlatform } from '../testing/fakePlatform';
import { useQuery } from './useQuery';

const SUMMARY = {
  issueKey: 'INC-7',
  awareness: { at: '2026-11-14T04:44:00.000Z', source: 'created' as const },
};

describe('useQuery', () => {
  it('starts loading, then succeeds', async () => {
    const platform = createFakePlatform({
      handlers: { 'v1.incident.getSummary': () => ({ ok: true, data: SUMMARY }) },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
        {children}
      </PlatformProvider>
    );
    const { result } = renderHook(() => useQuery('v1.incident.getSummary', {}), { wrapper });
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
    const platform = createFakePlatform({ handlers: { 'v1.incident.getSummary': handler } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
        {children}
      </PlatformProvider>
    );
    const { result } = renderHook(() => useQuery('v1.incident.getSummary', {}), { wrapper });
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
