import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '../platform/PlatformProvider';
import { createFakePlatform, type FakeHandlers } from '../testing/fakePlatform';
import { useMutation } from './useMutation';

const KEY = '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e1f';
const INPUT = { idempotencyKey: KEY };

function hook(handlers: FakeHandlers) {
  const platform = createFakePlatform({ handlers });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
      {children}
    </PlatformProvider>
  );
  return renderHook(() => useMutation('v1.impact.loadDemo'), { wrapper });
}

describe('useMutation', () => {
  it('is idle until run, pending while it runs, and returns the envelope', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    const handler = vi.fn(() => new Promise((r) => (resolve = r)));
    const { result } = hook({ 'v1.impact.loadDemo': handler as never });
    expect(result.current).toMatchObject({ pending: false, error: null });
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = result.current.run(INPUT);
    });
    expect(result.current.pending).toBe(true);
    expect(handler).toHaveBeenCalledWith(INPUT);
    await act(async () => {
      resolve({
        ok: false,
        error: { code: 'PERMISSION', message: 'No', retryable: false, requestId: 'r' },
      });
      await done;
    });
    expect(result.current).toMatchObject({ pending: false, error: { code: 'PERMISSION' } });
  });

  it('clears the error when run again', async () => {
    const handler = vi
      .fn()
      .mockReturnValueOnce({
        ok: false,
        error: { code: 'INTERNAL', message: 'x', retryable: true, requestId: 'r' },
      })
      .mockReturnValueOnce(new Promise(() => undefined));
    const { result } = hook({ 'v1.impact.loadDemo': handler });
    await act(async () => {
      await result.current.run(INPUT);
    });
    expect(result.current.error).not.toBeNull();
    act(() => {
      void result.current.run(INPUT);
    });
    expect(result.current.error).toBeNull();
  });
});
