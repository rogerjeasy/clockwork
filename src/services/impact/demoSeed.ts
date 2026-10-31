import type { ImpactCatalogue } from '@clockwork/shared/impact';
import type { EntityProfile } from '@clockwork/shared/rules';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { PermissionError, UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ImpactCataloguePort, StoredCatalogue } from '../../ports/impactCatalogue';
import type { ServiceDeskPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { ensureDemoProfile } from '../profile/demoProfile';
import type { ImpactContext } from './impactService';

/** The Northwind demo (DESIGN.md §9): what it loads and how it links the incident. */
export interface DemoStory {
  readonly profile: EntityProfile;
  readonly catalogue: ImpactCatalogue;
  /** The services the demo incident affects. */
  readonly serviceIds: readonly string[];
  /** The customer who raised the incident, named in its Organizations field. */
  readonly namedCustomerId: string;
}

export interface DemoSeedDeps {
  readonly profiles: ProfileStorePort;
  readonly catalogue: ImpactCataloguePort;
  readonly serviceDesk: ServiceDeskPort;
  readonly demo: DemoStory;
  readonly events: BoardEventsPort;
  readonly now: () => string;
  readonly sha256: Hasher;
}

const OWN_CATALOGUE = 'This site already describes its own services and customers.';
const BUSY = 'Someone else is changing this site’s services. Try again.';

const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.map((x) => x.id).join() === b.map((x) => x.id).join();

function isDemo(stored: StoredCatalogue | null, demo: ImpactCatalogue): boolean {
  if (stored === null) return true;
  const { services, customers } = stored.catalogue;
  if (services.length === 0 && customers.length === 0) return true;
  return sameIds(services, demo.services) && sameIds(customers, demo.customers);
}

type SeedOutcome = 'linked' | 'not_permitted' | 'no_service_desk';

// Jira refused the caller (not an agent on that desk): the seed carries on without JSM.
const REFUSED = Symbol('refused');
function refused(error: unknown): typeof REFUSED {
  if (error instanceof PermissionError) return REFUSED;
  throw error;
}

/**
 * Creates the demo's customers as JSM organisations on the incident's service
 * desk (design D11). The desk is found first, so nothing is created for a
 * project without one. When the caller may not create or add organisations,
 * the customers keep whatever ids exist and the seed says why (D14).
 */
async function linkOrganizations(
  deps: DemoSeedDeps,
  context: ImpactContext,
  catalogue: ImpactCatalogue,
): Promise<{ catalogue: ImpactCatalogue; outcome: SeedOutcome }> {
  const desk = await deps.serviceDesk.serviceDeskOf(context.issue.projectKey).catch(refused);
  if (desk === REFUSED) return { catalogue, outcome: 'not_permitted' };
  if (desk === null) return { catalogue, outcome: 'no_service_desk' };
  const ids = await deps.serviceDesk
    .ensureOrganizations(catalogue.customers.map((c) => c.name))
    .catch(refused);
  if (ids === REFUSED) return { catalogue, outcome: 'not_permitted' };
  const customers = catalogue.customers.map((c) => ({ ...c, orgId: ids.get(c.name) ?? c.orgId }));
  const orgIds = customers.flatMap((c) => (c.orgId === null ? [] : [c.orgId]));
  // Organisations that now exist stay linked, even if the desk refuses them.
  const added = await deps.serviceDesk.addToServiceDesk(desk, orgIds).then(() => true, refused);
  return {
    catalogue: { ...catalogue, customers },
    outcome: added === REFUSED ? 'not_permitted' : 'linked',
  };
}

/** Loads the demo profile and catalogue; links the demo customer to the incident. */
export async function seedDemo(
  deps: DemoSeedDeps,
  context: ImpactContext,
  accountId: string,
): Promise<{ organizations: SeedOutcome }> {
  const profile = await ensureDemoProfile(deps.profiles, deps.demo.profile, {
    by: accountId,
    at: deps.now(),
    sha256: deps.sha256,
  });
  if (!isDemo(context.stored, deps.demo.catalogue)) throw new ValidationError(OWN_CATALOGUE);
  const base = context.stored?.catalogue.customers.length
    ? context.stored.catalogue
    : deps.demo.catalogue;
  const { catalogue, outcome } = await linkOrganizations(deps, context, base);
  const changed = JSON.stringify(catalogue) !== JSON.stringify(context.stored?.catalogue);
  if (changed) {
    // One key per version, as for the demo profile: two loads at once write it once.
    const expectedVersion = context.stored?.version ?? 0;
    const outcome = await deps.catalogue.save({
      doc: catalogue,
      expectedVersion,
      by: accountId,
      at: deps.now(),
      reason: null,
      idempotencyKey: `demo-catalogue-${String(expectedVersion + 1)}`,
      requestHash: deps.sha256(canonicalJson({ catalogue, expectedVersion })),
    });
    if (outcome.kind === 'conflict' || outcome.kind === 'key_reused') {
      throw new UpstreamUnavailable(BUSY);
    }
  }
  const named = catalogue.customers.find((c) => c.id === deps.demo.namedCustomerId)?.orgId;
  if (outcome === 'linked' && named) {
    // Best effort: the demo still works if the field is not on this project's screens.
    await deps.serviceDesk.addToIssue(context.issue.key, [named]).catch(() => undefined);
  }
  if (profile !== 'unchanged' || changed) await deps.events.boardChanged(accountId);
  return { organizations: outcome };
}
