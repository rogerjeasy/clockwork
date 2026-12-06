import type { InputOf, OutputOf } from '@clockwork/shared';
import { EMPTY_CATALOGUE, type ImpactCatalogue } from '@clockwork/shared/impact';
import type { Regime } from '@clockwork/shared/rules';
import { allows, allowsManual } from '../../domain/access/policy';
import type { Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { PermissionError, ValidationError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { JiraPort, JiraUser } from '../../ports/jira';
import type { OrganizationsPort, ServiceDeskPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import { createIncidentReader, type IncidentSnapshot } from '../incident/incidentReader';
import { isDemoProfile } from '../profile/demoProfile';
import { seedDemo, type DemoStory } from './demoSeed';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface ImpactServiceDeps {
  readonly jira: JiraPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly catalogue: ImpactCataloguePort;
  readonly organizations: OrganizationsPort;
  readonly serviceDesk: ServiceDeskPort;
  readonly access: AccessPort;
  readonly regimes: readonly Regime[];
  readonly demo: DemoStory;
  readonly now: () => string;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
}

type View = OutputOf<'v1.impact.get'>;

/** The Impact tab of one incident (PRODUCT.md F3). Each method returns the new view. */
export interface ImpactService {
  get(issueKey: string, accountId: string): Promise<View>;
  setServices(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.impact.setServices'>,
  ): Promise<View>;
  loadDemo(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.impact.loadDemo'>,
  ): Promise<OutputOf<'v1.impact.loadDemo'>>;
}

/** Everything one view of an incident's impact is built from. */
export type ImpactContext = IncidentSnapshot;

const REMOVED_WITHOUT_REASON = 'Say why a service is no longer affected.';
const UNKNOWN_SERVICE = 'One of these services is no longer in Clockwork. Reopen the dialog.';

export function createImpactService(deps: ImpactServiceDeps): ImpactService {
  const reader = createIncidentReader(deps);
  const load = (issueKey: string, accountId: string) => reader.read(issueKey, accountId);

  async function view(context: ImpactContext): Promise<View> {
    const catalogue: ImpactCatalogue = context.stored?.catalogue ?? EMPTY_CATALOGUE;
    const impact = reader.impactOf(context);
    // Names are a courtesy: a caller without "Browse users" still gets the impact.
    let people: readonly JiraUser[] = [];
    if (context.affected) people = await deps.jira.getUsers([context.affected.by]).catch(() => []);
    const empty = catalogue.services.length === 0 && catalogue.customers.length === 0;
    return {
      issueKey: context.issue.key,
      generatedAt: context.now,
      awarenessAt: effectiveAwareness(context.issue.createdAt, context.records),
      impact,
      catalogue: {
        services: catalogue.services.map(({ id, name, criticality, dataCategories }) => ({
          id,
          name,
          criticality,
          dataCategories,
        })),
        customers: catalogue.customers.length,
      },
      people: [...people],
      access: {
        canEdit: allows('impact.edit', context.access),
        // Only where it could succeed: a site with its own profile is never given the demo.
        canLoadDemo:
          empty &&
          allows('profile.useDemo', context.access) &&
          (context.profile === null || isDemoProfile(context.profile, deps.demo.profile)),
        canTrack: context.profile !== null && allowsManual(context.access, true),
      },
    };
  }

  function servicesChange(
    context: ImpactContext,
    accountId: string,
    input: InputOf<'v1.impact.setServices'>,
  ): RecordChange | null {
    if (!allows('impact.edit', context.access)) throw new PermissionError();
    const byId = new Map((context.stored?.catalogue.services ?? []).map((s) => [s.id, s]));
    const services = input.serviceIds.map((id) => {
      const service = byId.get(id);
      if (!service) throw new ValidationError(UNKNOWN_SERVICE);
      return { id, name: service.name };
    });
    const current = new Set(context.affected?.services.map((service) => service.id) ?? []);
    const next = new Set(input.serviceIds);
    const removed = [...current].some((id) => !next.has(id));
    if (removed && input.reason === null) throw new ValidationError(REMOVED_WITHOUT_REASON);
    if (context.affected && !removed && current.size === next.size) return null;
    return {
      kind: 'impact_services',
      services,
      reason: input.reason,
      by: accountId,
      at: context.now,
    };
  }

  return {
    async get(issueKey, accountId) {
      return view(await load(issueKey, accountId));
    },

    setServices(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => load(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: withoutKey('impact_services', input),
        actor: accountId,
        change: (context) => servicesChange(context, accountId, input),
        answer: view,
      });
    },

    async loadDemo(issueKey, accountId, input) {
      const context = await load(issueKey, accountId);
      if (!allows('profile.useDemo', context.access)) throw new PermissionError();
      const seed = await seedDemo(deps, context, accountId);
      const linked = await appendOnce(deps, {
        load: () => load(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: withoutKey('demo_links', input),
        actor: accountId,
        // Links what the demo story needs only once: services someone recorded stay.
        change: (current) =>
          current.affected === null
            ? servicesChange(current, accountId, {
                serviceIds: [...deps.demo.serviceIds],
                reason: null,
                idempotencyKey: input.idempotencyKey,
              })
            : null,
        answer: view,
      });
      return { ...linked, seed };
    },
  };
}
