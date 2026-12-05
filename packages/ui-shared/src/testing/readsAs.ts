// Compiled injects its rules as <style> elements beside the styled element in
// tests, so text split across styled spans (a date kept whole, for example)
// carries CSS in its textContent. These read text as a person sees it.

function visibleText(node: Node): string {
  if (node.nodeName === 'STYLE') return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  return [...node.childNodes].map(visibleText).join('');
}

/**
 * A Testing Library matcher for the innermost element that reads `text`, even
 * when the text is split across elements: `getByText(readsAs('Since 2025-01-17'))`.
 */
export function readsAs(text: string) {
  return (_content: string, element: Element | null): boolean =>
    element !== null &&
    visibleText(element) === text &&
    ![...element.children].some((child) => visibleText(child) === text);
}

/** An element's text as a person sees it, without Compiled's injected rules. */
export function textOf(element: Element): string {
  return visibleText(element);
}
