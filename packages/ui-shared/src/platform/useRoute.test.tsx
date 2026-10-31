import { screen } from '@testing-library/react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createFakePlatform } from '../testing/fakePlatform';
import { renderWithPlatform } from '../testing/render';
import { useRoute } from './useRoute';

function Shown() {
  const route = useRoute();
  return <p>{route === null ? 'waiting' : `route:${route}`}</p>;
}

describe('useRoute (F1.1 P1)', () => {
  it('shows the subpage the host names, and follows the sidebar when it changes', async () => {
    let change: (route: string) => void = () => undefined;
    const stop = vi.fn();
    const platform = {
      ...createFakePlatform(),
      watchRoute: (onRoute: (route: string) => void) => {
        change = onRoute;
        onRoute('profile');
        return Promise.resolve(stop);
      },
    };
    const { unmount } = renderWithPlatform(<Shown />, platform);
    expect(await screen.findByText('route:profile')).toBeVisible();
    act(() => {
      change('obligations');
    });
    expect(screen.getByText('route:obligations')).toBeVisible();
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('shows the page itself when the host has no history to follow', async () => {
    const platform = {
      ...createFakePlatform(),
      watchRoute: () => Promise.reject(new Error('no history')),
    };
    renderWithPlatform(<Shown />, platform);
    expect(await screen.findByText('route:')).toBeVisible();
  });

  it('stops listening when unmounted before the host answers', async () => {
    const stop = vi.fn();
    let answer: (unlisten: () => void) => void = () => undefined;
    const platform = {
      ...createFakePlatform(),
      watchRoute: () =>
        new Promise<() => void>((resolve) => {
          answer = resolve;
        }),
    };
    const { unmount } = renderWithPlatform(<Shown />, platform);
    unmount();
    await act(async () => {
      answer(stop);
      await Promise.resolve();
    });
    expect(stop).toHaveBeenCalled();
  });
});
