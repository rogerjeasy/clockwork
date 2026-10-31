import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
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

// Dialogs are lazy-loaded into the modal surface. Under the full suite with
// coverage the first load can take longer than the 1 s default; a real wait,
// not a retry, so a test still fails when the element never appears.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  // Surfaces remember per-viewer conveniences (tab, open notice); each test starts fresh.
  localStorage.clear();
});
