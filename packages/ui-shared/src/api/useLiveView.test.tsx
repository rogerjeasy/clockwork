import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { PlatformProvider } from '../platform/PlatformProvider';
import { createFakePlatform, type FakeHandlers } from '../testing/fakePlatform';
import { IMPACTS } from '../testing';
import { useLiveView } from './useLiveView';

function render(handlers: FakeHandlers, version = 0) {
  const platform = createFakePlatform({ handlers });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PlatformProvider platform={platform} context={{ timezone: 'UTC', locale: 'en-GB' }}>
      {children}
    </PlatformProvider>
  );
  return renderHook(({ v }: { v: number }) => useLiveView('v1.impact.get', {}, v), {
    wrapper,
    initialProps: { v: version },
  });
}

describe('useLiveView', () => {
  it('loads once, then shows the newest view without going back to loading', async () => {
    let calls = 0;
    const { result, rerender } = render({
      'v1.impact.get': () => ({
        ok: true,
        data: (calls += 1) === 1 ? IMPACTS.nothingRecorded : IMPACTS.demo,
      }),
    });
    await waitFor(() => {
      expect(result.current.view).toEqual(IMPACTS.nothingRecorded);
    });
    rerender({ v: 1 });
    await waitFor(() => {
      expect(result.current.view).toEqual(IMPACTS.demo);
    });
    expect(result.current.query.status).toBe('success');
  });

  it('shows a view an action returned, with its notice, until a newer one arrives', async () => {
    const { result } = render({
      'v1.impact.get': () => ({ ok: true, data: IMPACTS.nothingRecorded }),
    });
    await waitFor(() => {
      expect(result.current.view).toEqual(IMPACTS.nothingRecorded);
    });
    act(() => {
      result.current.replace(IMPACTS.demo, 'Affected services recorded.');
    });
    expect(result.current.view).toEqual(IMPACTS.demo);
    expect(result.current.notice).toBe('Affected services recorded.');
    act(() => {
      result.current.dismissNotice();
    });
    expect(result.current.notice).toBeNull();
  });

  it('keeps the view and reports the error when a refresh fails', async () => {
    let calls = 0;
    const { result } = render({
      'v1.impact.get': () =>
        (calls += 1) === 1
          ? { ok: true, data: IMPACTS.demo }
          : {
              ok: false,
              error: { code: 'RATE_LIMITED', message: 'Busy', retryable: true, requestId: 'r' },
            },
    });
    await waitFor(() => {
      expect(result.current.view).toEqual(IMPACTS.demo);
    });
    let error: unknown;
    await act(async () => {
      error = await result.current.refresh();
    });
    expect(error).toMatchObject({ code: 'RATE_LIMITED' });
    expect(result.current.view).toEqual(IMPACTS.demo);
  });

  it('has no view while loading', () => {
    const { result } = render({ 'v1.impact.get': () => new Promise(() => undefined) });
    expect(result.current.view).toBeNull();
  });
});
