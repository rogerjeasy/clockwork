/** What decides whether script may move focus; read from the browser unless a test passes it. */
export interface FocusEnvironment {
  /** The document is the top-level page, not inside an iframe. */
  readonly topLevel: boolean;
  /** `navigator.userActivation`, absent in browsers without it. */
  readonly userActivation?: { readonly isActive: boolean };
}

function currentEnvironment(): FocusEnvironment {
  // `navigator.userActivation` is missing from older browsers and from jsdom,
  // though the DOM typings declare it.
  const activation = (navigator as { userActivation?: { isActive: boolean } }).userActivation;
  return {
    topLevel: window.top === window.self,
    ...(activation && { userActivation: activation }),
  };
}

/**
 * Whether this document may move focus now. Jira's Custom UI iframes do not
 * grant `focus-without-user-activation`, so there `focus()` works only during
 * a user gesture in the same document; otherwise Chrome logs a
 * permissions-policy violation and leaves focus where it was. A fresh Forge
 * modal has seen no gesture, nor has the panel when a modal closes (the click
 * was in the modal's iframe). A top-level document, or a browser without
 * `navigator.userActivation`, moves focus as it always did.
 */
export function mayMoveFocus(environment: FocusEnvironment = currentEnvironment()): boolean {
  if (environment.topLevel) return true;
  return environment.userActivation?.isActive ?? true;
}

/**
 * Focuses `element` when this document may move focus, and otherwise leaves
 * focus alone; announce the change some other way too (a status region, a
 * labelled dialog). Returns whether focus was moved.
 */
export function focusIfAllowed(
  element: HTMLElement | null,
  environment?: FocusEnvironment,
): boolean {
  if (element === null || !mayMoveFocus(environment)) return false;
  element.focus();
  return true;
}
