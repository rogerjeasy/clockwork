import type { AccessPort, ProjectAccess } from '../../ports/access';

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
    { readonly at: number; readonly access: Promise<ProjectAccess> }
  >();
  return {
    forProject(request) {
      const key = `${request.accountId}\u0000${request.projectKey}`;
      const cached = entries.get(key);
      if (cached && options.now() - cached.at < options.ttlMs) return cached.access;
      const access = inner.forProject(request);
      entries.set(key, { at: options.now(), access });
      access.catch(() => entries.delete(key));
      return access;
    },
    holders: (request) => inner.holders(request),
  };
}
