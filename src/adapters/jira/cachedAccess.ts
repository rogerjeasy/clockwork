import type { AccessPort, ProjectAccess, SiteAccess } from '../../ports/access';

/**
 * Remembers each person's access per project for a short time, so the handler's
 * capability check and the service's finer check cost one Jira call between
 * them (ARCHITECTURE.md §15). Held in memory per function instance; a failure
 * is never remembered.
 */
export function createCachedAccess(
  inner: AccessPort,
  options: { readonly ttlMs: number; readonly now: () => number },
): AccessPort {
  const entries = new Map<
    string,
    { readonly at: number; readonly access: Promise<ProjectAccess | SiteAccess> }
  >();
  function remembered<T extends ProjectAccess | SiteAccess>(
    key: string,
    ask: () => Promise<T>,
  ): Promise<T> {
    const cached = entries.get(key);
    // Each key is only ever filled by the same `ask`, so its type is the one stored.
    if (cached && options.now() - cached.at < options.ttlMs) return cached.access as Promise<T>;
    const access = ask();
    entries.set(key, { at: options.now(), access });
    access.catch(() => entries.delete(key));
    return access;
  }
  return {
    forProject: (request) =>
      remembered(`${request.accountId}\u0000${request.projectKey}`, () =>
        inner.forProject(request),
      ),
    // A project key never contains a NUL, so the site entry cannot collide with one.
    forSite: (request) => remembered(`${request.accountId}\u0000`, () => inner.forSite(request)),
    // Not remembered: only the admin page asks, rarely, and admin status must be current.
    jiraAdmin: (request) => inner.jiraAdmin(request),
    holders: (request) => inner.holders(request),
  };
}
