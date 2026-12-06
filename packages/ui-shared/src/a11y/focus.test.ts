import { describe, expect, it, vi } from 'vitest';
import { focusIfAllowed, mayMoveFocus, type FocusEnvironment } from './focus';

const framed = (userActivation?: { isActive: boolean }): FocusEnvironment => ({
  topLevel: false,
  ...(userActivation && { userActivation }),
});

describe('mayMoveFocus', () => {
  it('lets a top-level document move focus at any time', () => {
    expect(mayMoveFocus({ topLevel: true, userActivation: { isActive: false } })).toBe(true);
  });

  it('lets a framed document move focus while a user gesture is active', () => {
    expect(mayMoveFocus(framed({ isActive: true }))).toBe(true);
  });

  it('keeps a framed document from moving focus without a user gesture', () => {
    // Jira's iframes do not grant focus-without-user-activation: the call would
    // log a permissions-policy violation and do nothing.
    expect(mayMoveFocus(framed({ isActive: false }))).toBe(false);
  });

  it('moves focus as before where the browser cannot say', () => {
    expect(mayMoveFocus(framed())).toBe(true);
  });

  it('reads the current document when no environment is given', () => {
    // jsdom runs top level.
    expect(mayMoveFocus()).toBe(true);
  });
});

describe('focusIfAllowed', () => {
  const element = () => {
    const el = document.createElement('div');
    el.tabIndex = -1;
    document.body.append(el);
    return el;
  };

  it('focuses the element when focus may move', () => {
    const el = element();
    expect(focusIfAllowed(el, framed({ isActive: true }))).toBe(true);
    expect(el).toHaveFocus();
    el.remove();
  });

  it('leaves focus where it is otherwise, without calling focus()', () => {
    const el = element();
    const focus = vi.spyOn(el, 'focus');
    expect(focusIfAllowed(el, framed({ isActive: false }))).toBe(false);
    expect(focus).not.toHaveBeenCalled();
    expect(el).not.toHaveFocus();
    el.remove();
  });

  it('does nothing without an element', () => {
    expect(focusIfAllowed(null, framed({ isActive: true }))).toBe(false);
  });
});
