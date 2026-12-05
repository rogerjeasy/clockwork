import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { PermissionError } from '../../platform/errors';
import type { ServiceDeskPort } from '../../ports/organizations';

// The Northwind demo's catalogue and its customers as JSM organisations
// (DESIGN.md §9, design D11). Both demo paths use these: the issue panel's
// "load the demo" for one incident, and the Setup page's demo job (F12, ADR-38).

const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.map((x) => x.id).join() === b.map((x) => x.id).join();

/** Whether a stored catalogue is the demo's (or empty), so the demo may write over it. */
export function isDemoCatalogue(stored: ImpactCatalogue | null, demo: ImpactCatalogue): boolean {
  if (stored === null) return true;
  if (stored.services.length === 0 && stored.customers.length === 0) return true;
  return sameIds(stored.services, demo.services) && sameIds(stored.customers, demo.customers);
}

export type LinkOutcome = 'linked' | 'not_permitted' | 'no_service_desk';

/** What a caller that must track what it creates does between the steps. */
export interface LinkHooks {
  /** Runs once the service desk is known, before any organisation is created. */
  readonly beforeCreate?: () => Promise<void>;
  /** Runs once every organisation exists, before any is added to the desk. */
  readonly afterCreate?: (ids: ReadonlyMap<string, string>) => Promise<void>;
}

// Jira refused the caller (not an agent on that desk): the demo carries on without JSM.
const REFUSED = Symbol('refused');
function refused(error: unknown): typeof REFUSED {
  if (error instanceof PermissionError) return REFUSED;
  throw error;
}

/**
 * Creates the catalogue's customers as JSM organisations on the project's
 * service desk and adds them to it. The desk is found first, so nothing is
 * created for a project without one. When Jira refuses, the customers keep
 * whatever ids exist and the outcome says why (design D14).
 */
export async function linkOrganizations(
  serviceDesk: ServiceDeskPort,
  projectKey: string,
  catalogue: ImpactCatalogue,
  hooks: LinkHooks = {},
): Promise<{ readonly catalogue: ImpactCatalogue; readonly outcome: LinkOutcome }> {
  const desk = await serviceDesk.serviceDeskOf(projectKey).catch(refused);
  if (desk === REFUSED) return { catalogue, outcome: 'not_permitted' };
  if (desk === null) return { catalogue, outcome: 'no_service_desk' };
  await hooks.beforeCreate?.();
  const ids = await serviceDesk
    .ensureOrganizations(catalogue.customers.map((c) => c.name))
    .catch(refused);
  if (ids === REFUSED) return { catalogue, outcome: 'not_permitted' };
  await hooks.afterCreate?.(ids);
  const customers = catalogue.customers.map((c) => ({ ...c, orgId: ids.get(c.name) ?? c.orgId }));
  const orgIds = customers.flatMap((c) => (c.orgId === null ? [] : [c.orgId]));
  // Organisations that now exist stay linked, even if the desk refuses them.
  const added = await serviceDesk.addToServiceDesk(desk, orgIds).then(() => true, refused);
  return {
    catalogue: { ...catalogue, customers },
    outcome: added === REFUSED ? 'not_permitted' : 'linked',
  };
}
