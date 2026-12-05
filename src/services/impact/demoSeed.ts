import type { ImpactCatalogue } from '@clockwork/shared/impact';
import type { EntityProfile } from '@clockwork/shared/rules';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { ServiceDeskPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { ensureDemoProfile } from '../profile/demoProfile';
import { isDemoCatalogue, linkOrganizations, type LinkOutcome } from './demoCatalogue';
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

/** Loads the demo profile and catalogue; links the demo customer to the incident. */
export async function seedDemo(
  deps: DemoSeedDeps,
  context: ImpactContext,
  accountId: string,
): Promise<{ organizations: LinkOutcome }> {
  const profile = await ensureDemoProfile(deps.profiles, deps.demo.profile, {
    by: accountId,
    at: deps.now(),
    sha256: deps.sha256,
  });
  if (!isDemoCatalogue(context.stored?.catalogue ?? null, deps.demo.catalogue)) {
    throw new ValidationError(OWN_CATALOGUE);
  }
  const base = context.stored?.catalogue.customers.length
    ? context.stored.catalogue
    : deps.demo.catalogue;
  const { catalogue, outcome } = await linkOrganizations(
    deps.serviceDesk,
    context.issue.projectKey,
    base,
  );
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
