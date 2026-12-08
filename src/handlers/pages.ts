import { createHash, randomUUID } from 'node:crypto';
import { contracts, type PageContractKey } from '@clockwork/shared';
import api from '@forge/api';
import Resolver from '@forge/resolver';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createCachedAccess } from '../adapters/jira/cachedAccess';
import { Queue } from '@forge/events';
import { createDrillQueue } from '../adapters/events/drillQueue';
import { createDrillIncidentFinder } from '../adapters/jira/drillIncidentFinder';
import { createIncidentCreator } from '../adapters/jira/incidentCreator';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import { createDrillReportPdf } from '../adapters/pdf/drillReportPdf';
import { createSqlDrillStore } from '../adapters/sql/drillStore';
import { createOrganizationsAdapter } from '../adapters/jira/organizationsAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { allows } from '../domain/access/policy';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createAuthorizer } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import { createCatalogueService } from '../services/catalogue/catalogueService';
import { createDrillService } from '../services/drill/drillService';
import { createPortfolioService } from '../services/portfolio/portfolioService';
import { createProfileService } from '../services/profile/profileService';
import { createRegimeLibrary } from '../services/regimes/regimeLibrary';
import { createWallService } from '../services/wall/wallService';
import { createAdminHandlers } from '../composition/admin';
import { PRODUCER } from '../composition/product';
import { createSqlClient } from '../composition/sql';

// Composition root for the full-page surfaces: the project page, and the global
// page's Obligations wall, Entity profile and Portfolio (F4.4, F1.1, F11). Every Jira read is
// as the user, so Jira itself returns only the incidents the caller may open
// (F4.4 D4). The global page's Drills route starts and reviews drills (F10),
// and its Setup route serves Setup and Roles to Jira admins with the admin
// page's own handlers and checks (composition/admin.ts), because Jira no
// longer lists app admin pages where an admin would look for them.
const logger = createLogger();
const http = { logger };
const asUser: JiraRequest = (path, init) => api.asUser().requestJira(path, init);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const sqlClient = createSqlClient();
const search = createIncidentSearchAdapter({ requestJira: asUser, http });
const incidents = createSqlIncidentStore({ client: sqlClient, sha256 });
const profiles = createSqlProfileStore({ client: sqlClient, sha256 });
const jira = createJiraRestAdapter({ requestJira: asUser, http });
const roleMapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
const access = createCachedAccess(
  createJiraAccessAdapter({
    requestJira: asUser,
    // ARCHITECTURE.md §15: who is in a mapped project role or group.
    requestJiraAsApp: (path) => api.asApp().requestJira(path),
    mapping: async () => (await roleMapping.current())?.doc ?? null,
    http,
  }),
  { ttlMs: 5 * 60_000, now: () => Date.now() },
);

const catalogueStore = createSqlCatalogueStore({ client: sqlClient, sha256 });
const wall = createWallService({
  search,
  incidents,
  profiles,
  catalogue: catalogueStore,
  jira,
  regimes: BUILTIN_REGIMES,
  now: nowIso,
});
const profile = createProfileService({
  profiles,
  access,
  search,
  incidents,
  jira,
  regimes: BUILTIN_REGIMES,
  now: nowIso,
  sha256,
});

const catalogue = createCatalogueService({
  catalogue: catalogueStore,
  profiles,
  access,
  organizations: createOrganizationsAdapter({
    requestJira: asUser,
    http,
    now: () => performance.now(),
    fieldTtlMs: 5 * 60_000,
  }),
  jira,
  sha256,
  now: nowIso,
});

const regimes = createRegimeLibrary({ regimes: BUILTIN_REGIMES, profiles, now: nowIso });

// Drill Mode (F10, ADR-39): the drill's incident is created as the caller, so
// Jira's own Create issues permission applies on top of the drill.run check.
const drills = createDrillService({
  creator: createIncidentCreator({ requestJira: asUser, http }),
  // ARCHITECTURE.md §15: a lost start's incident is found by its stamp, as the app.
  finder: createDrillIncidentFinder({
    requestJira: (path, init) => api.asApp().requestJira(path, init),
    http,
  }),
  jira,
  search,
  access,
  catalogue: catalogueStore,
  profiles,
  incidents,
  drills: createSqlDrillStore({ client: sqlClient }),
  queue: createDrillQueue({ push: (event) => new Queue({ key: 'drill' }).push(event) }),
  renderer: createDrillReportPdf({ producer: PRODUCER }),
  regimes: BUILTIN_REGIMES,
  sha256,
  newId: randomUUID,
  now: nowIso,
});

const portfolio = createPortfolioService({
  history: search,
  incidents,
  profiles,
  access,
  regimes: BUILTIN_REGIMES,
  now: nowIso,
});

const deny = () => Promise.resolve(false);
/** A site-wide setting's edit: granted by site roles, which come from groups only (F1.1 P2). */
const siteEdit =
  (capability: 'profile.edit' | 'catalogue.edit') =>
  async (caller: { readonly accountId: string }) =>
    allows(capability, {
      ...(await access.forSite({ accountId: caller.accountId })),
      canEditIssues: false,
    });
const allow = () => Promise.resolve(true);

const defineHandler = createHandlerFactory({
  logger,
  authorizer: createAuthorizer({
    // Enforced by Jira itself: incidents are searched as the user (F4.4 D4).
    'incident.view': allow,
    'settings.view': allow,
    // Site-wide: Jira admins and Compliance Owners granted through a group (F1.1 P2).
    'profile.edit': siteEdit('profile.edit'),
    'catalogue.edit': siteEdit('catalogue.edit'),
    // Every incident action happens in the incident's panel; roles are mapped in Jira settings.
    'decision.record': deny,
    'clock.pauseExtend': deny,
    'obligation.addManual': deny,
    'submission.record': deny,
    'profile.useDemo': deny,
    'impact.edit': deny,
    'facts.enter': deny,
    'draft.view': deny,
    'draft.edit': deny,
    'draft.approve': deny,
    'settings.manage': deny,
    'evidence.view': deny,
    'evidence.export': deny,
    // The project is named in the payload: drillService checks drill.run on it
    // (Compliance Owners and Jira admins, DESIGN.md §4) before anything is created.
    'drill.run': allow,
    // Granted per project by the portfolio service: a role held through a group,
    // or a project role on the incidents' projects (ADR-40). Jira hides the rest.
    'portfolio.view': allow,
    // Awareness is recorded in the incident's panel (F13).
    'awareness.record': deny,
    'awareness.correct': deny,
  }),
  newRequestId: randomUUID,
  now: () => performance.now(),
});

const site = () => ({});

const handlers = {
  'v1.wall.get': defineHandler({
    contract: contracts['v1.wall.get'],
    capability: 'incident.view',
    scope: (ctx) => ({ projectKey: ctx.pageProject() }),
    run: ({ scope }) => wall.get(scope.projectKey),
  }),
  'v1.profile.get': defineHandler({
    contract: contracts['v1.profile.get'],
    capability: 'settings.view',
    scope: site,
    run: ({ caller }) => profile.get(caller.accountId),
  }),
  'v2.profile.review': defineHandler({
    contract: contracts['v2.profile.review'],
    capability: 'profile.edit',
    scope: site,
    run: ({ input }) => profile.review(input),
  }),
  'v1.profile.save': defineHandler({
    contract: contracts['v1.profile.save'],
    capability: 'profile.edit',
    scope: site,
    run: ({ input, caller }) => profile.save(caller.accountId, input),
  }),
  'v2.profile.history': defineHandler({
    contract: contracts['v2.profile.history'],
    capability: 'settings.view',
    scope: site,
    run: () => profile.history(),
  }),
  'v1.catalogue.get': defineHandler({
    contract: contracts['v1.catalogue.get'],
    capability: 'settings.view',
    scope: site,
    run: ({ caller }) => catalogue.get(caller.accountId),
  }),
  'v1.catalogue.change': defineHandler({
    contract: contracts['v1.catalogue.change'],
    capability: 'catalogue.edit',
    scope: site,
    run: ({ input, caller }) => catalogue.change(caller.accountId, input),
  }),
  'v1.catalogue.organizations': defineHandler({
    contract: contracts['v1.catalogue.organizations'],
    capability: 'catalogue.edit',
    scope: site,
    run: () => catalogue.organizations(),
  }),
  'v1.catalogue.history': defineHandler({
    contract: contracts['v1.catalogue.history'],
    capability: 'settings.view',
    scope: site,
    run: () => catalogue.history(),
  }),
  'v1.regimes.list': defineHandler({
    contract: contracts['v1.regimes.list'],
    capability: 'settings.view',
    scope: site,
    run: () => regimes.list(),
  }),
  'v2.regimes.get': defineHandler({
    contract: contracts['v2.regimes.get'],
    capability: 'settings.view',
    scope: site,
    run: ({ input }) => regimes.get(input.id),
  }),
  // Listed only where Jira lets the caller open the drill's incident.
  'v1.drills.list': defineHandler({
    contract: contracts['v1.drills.list'],
    capability: 'incident.view',
    scope: site,
    run: ({ caller }) => drills.view(caller),
  }),
  'v1.drills.start': defineHandler({
    contract: contracts['v1.drills.start'],
    capability: 'drill.run',
    scope: site,
    run: ({ input, caller }) => drills.start(input, caller),
  }),
  'v1.drills.end': defineHandler({
    contract: contracts['v1.drills.end'],
    capability: 'drill.run',
    scope: site,
    run: ({ input, caller }) => drills.end(input, caller),
  }),
  'v1.drills.exportReport': defineHandler({
    contract: contracts['v1.drills.exportReport'],
    capability: 'incident.view',
    scope: site,
    run: ({ input, caller }) => drills.exportReport(input, caller),
  }),
  'v1.portfolio.get': defineHandler({
    contract: contracts['v1.portfolio.get'],
    capability: 'portfolio.view',
    scope: site,
    run: ({ input, caller }) => portfolio.get(caller.accountId, input),
  }),
} satisfies Record<PageContractKey, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries({ ...handlers, ...createAdminHandlers(logger) })) {
  resolver.define(key, handler);
}

export const handler = resolver.getDefinitions();
