/**
 * A link from another system, kept only when it is an http(s) address: a
 * sign's link is rendered as a clickable href, and a `javascript:` or `data:`
 * URL from a pull request or page would run in the panel.
 */
export function webLink(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}
