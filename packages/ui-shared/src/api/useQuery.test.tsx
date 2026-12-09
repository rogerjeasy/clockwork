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
        // Not retryable, so it is shown at once rather than retried on its own.
        error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Down', retryable: false, requestId: 'r1' },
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

  it('loads again whenever its refresh key changes', async () => {
    const handler = vi.fn().mockReturnValue({ ok: true, data: SUMMARY });
    const platform = createFakePlatform({ handlers: { 'v1.clocks.getBoard': handler } });
    // One context object, so a rerender keeps the same client.
    const context = { timezone: 'UTC', locale: 'en-GB' };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={context}>
        {children}
      </PlatformProvider>
    );
    const { result, rerender } = renderHook(
      ({ refresh }: { refresh: string }) => useQuery('v1.clocks.getBoard', {}, { refresh }),
      { wrapper, initialProps: { refresh: '1' } },
    );
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });
    const calls = handler.mock.calls.length;
    rerender({ refresh: '1' });
    expect(result.current.status).toBe('success');
    expect(handler).toHaveBeenCalledTimes(calls);
    rerender({ refresh: '2' });
    // The last answer stays on screen, marked stale, while the fresh one loads.
    expect(result.current).toMatchObject({ status: 'success', data: SUMMARY, stale: true });
    await waitFor(() => {
      expect(result.current).not.toHaveProperty('stale');
    });
    expect(handler).toHaveBeenCalledTimes(calls + 1);
  });

  const PREPARING = {
    ok: false,
    error: {
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Clockwork is finishing its setup on this site.',
      retryable: true,
      requestId: 'r2',
    },
  } as const;

  /** Answers with each of `answers` in turn, then the last one forever. */
  function waitingQuery(...answers: (typeof PREPARING | { ok: true; data: typeof SUMMARY })[]) {
    const handler = vi.fn(() => (answers.length > 1 ? answers.shift() : answers[0]) ?? PREPARING);
    const platform = createFakePlatform({ handlers: { 'v1.clocks.getBoard': handler } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
        {children}
      </PlatformProvider>
    );
    return { handler, ...renderHook(() => useQuery('v1.clocks.getBoard', {}), { wrapper }) };
  }

  it('waits and tries a retryable upstream error again on its own, 2, 4 and 8 s apart', async () => {
    vi.useFakeTimers();
    try {
      const { handler, result } = waitingQuery(PREPARING, PREPARING, { ok: true, data: SUMMARY });
      await act(() => vi.advanceTimersByTimeAsync(0));
      // Still loading, saying why it waits.
      expect(result.current).toMatchObject({ status: 'loading', waiting: PREPARING.error });
      await act(() => vi.advanceTimersByTimeAsync(1999));
      expect(handler).toHaveBeenCalledTimes(1);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(handler).toHaveBeenCalledTimes(2);
      expect(result.current).toMatchObject({ status: 'loading', waiting: PREPARING.error });
      await act(() => vi.advanceTimersByTimeAsync(4000));
      expect(result.current).toMatchObject({ status: 'success', data: SUMMARY });
      expect(result.current).not.toHaveProperty('waiting');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the error with Try again once a minute of waiting has not helped', async () => {
    vi.useFakeTimers();
    try {
      const { handler, result } = waitingQuery(PREPARING);
      await act(() => vi.advanceTimersByTimeAsync(0));
      // 2 + 4 + 8 + 16 s of waiting, then the last 30 s but one millisecond.
      for (const wait of [2000, 4000, 8000, 16_000, 29_999]) {
        await act(() => vi.advanceTimersByTimeAsync(wait));
      }
      expect(result.current.status).toBe('loading');
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(result.current).toMatchObject({ status: 'error', error: PREPARING.error });
      // 2 + 4 + 8 + 16 + 30 s: five tries after the first.
      expect(handler).toHaveBeenCalledTimes(6);
      // A person's retry starts the waiting over.
      act(() => {
        result.current.retry();
      });
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(result.current).toMatchObject({ status: 'loading', waiting: PREPARING.error });
    } finally {
      vi.useRealTimers();
    }
  });
});
