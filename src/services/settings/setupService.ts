import {
  MAPPABLE_ROLES,
  type OutputOf,
  type RecordSiteView,
  type RoleMapping,
  type SiteView,
} from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { heldBy } from '../../domain/access/roles';
import { entityReadiness } from '../../domain/profile/readiness';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentProjectRef } from '../../ports/incidentCreator';
import type { ProfileStorePort } from '../../ports/profileStore';
import type { SettingStore } from '../../ports/settings';
import { readinessView } from '../profile/views';
import { regimeSummary } from './regimeSummary';

type View = OutputOf<'v2.setup.get'>;

export interface SetupServiceDeps {
  readonly profiles: Pick<ProfileStorePort, 'current'>;
  readonly mapping: Pick<SettingStore<RoleMapping>, 'current'>;
  readonly catalogue: Pick<ImpactCataloguePort, 'get'>;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  /** Where the Confluence record stands (F7 C9); absent where it is not wired. */
  readonly record?: () => Promise<RecordSiteView>;
  /** The Jira Service Management projects with an Incident work type (F12), read as the admin. */
  readonly incidentProjects?: () => Promise<readonly IncidentProjectRef[]>;
}

const MAX_PROJECTS = 50;

/** The site's incident projects; `unavailable` when Jira would not list them, so the page still loads. */
async function siteView(read: () => Promise<readonly IncidentProjectRef[]>): Promise<SiteView> {
  try {
    const projects = await read();
    return { projects: 'read', incidentProjects: projects.slice(0, MAX_PROJECTS) };
  } catch {
    return { projects: 'unavailable', incidentProjects: [] };
  }
}

export interface SetupService {
  get(): Promise<View>;
}

/** The Setup page (F1.1 P10, DESIGN S11): what Clockwork can do on this site, and what it lacks. */
export function createSetupService(deps: SetupServiceDeps): SetupService {
  return {
    async get() {
      const now = deps.now();
      const [profile, mapping, catalogue, record, site] = await Promise.all([
        deps.profiles.current(),
        deps.mapping.current(),
        deps.catalogue.get(),
        // The rest of the page never waits on Confluence failing: the card is left out.
        deps.record?.().catch(() => undefined),
        deps.incidentProjects && siteView(deps.incidentProjects),
      ]);
      const entities = profile?.doc.entities ?? [];
      const readiness = entities.map((entity) =>
        readinessView(entityReadiness(entity, deps.regimes, now)),
      );
      const status =
        profile === null
          ? 'missing'
          : readiness.some((r) => r.missing.length > 0)
            ? 'incomplete'
            : 'ready';
      return {
        generatedAt: now,
        profile: {
          status,
          entities: entities.map(({ id, name }) => ({ id, name })),
          readiness,
          changed: profile && { version: profile.version, at: profile.at, by: profile.by },
        },
        roles: MAPPABLE_ROLES.map((role) => {
          const holding = heldBy(mapping?.doc ?? null, role);
          return {
            role,
            holding: holding.kind,
            mapped: holding.kind === 'mapped' ? holding.principals.length : 0,
          };
        }),
        catalogue: catalogue && {
          services: catalogue.catalogue.services.length,
          customers: catalogue.catalogue.customers.length,
        },
        regimes: deps.regimes.map(regimeSummary),
        ...(record && { record }),
        ...(site && { site }),
      };
    },
  };
}
