import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom has no matchMedia; Atlaskit reads it for reduced motion and breakpoints.
// Report "no match" so components render their default (mobile-first) layout.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => {
    const noop = () => undefined;
    // Older Atlaskit code still calls the legacy addListener/removeListener pair.
    const list = {
      matches: false,
      media: query,
      onchange: null,
      addEventListener: noop,
      removeEventListener: noop,
      addListener: noop,
      removeListener: noop,
      dispatchEvent: () => false,
    };
    return list as unknown as MediaQueryList;
  },
});

afterEach(() => {
  cleanup();
});
