import { createHash, randomUUID } from 'node:crypto';
import { contracts, type AdminContractKey } from '@clockwork/shared';
import api from '@forge/api';
import { Queue } from '@forge/events';
import { createConfluenceAdapter } from '../adapters/confluence/confluenceAdapter';
import { createRecordQueue } from '../adapters/events/recordQueue';
import { createSeedQueue } from '../adapters/events/seedQueue';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createServiceProjectAdapter } from '../adapters/jira/demoIssuesAdapter';
import { createJiraDirectoryAdapter } from '../adapters/jira/directoryAdapter';
import { createIncidentCreator } from '../adapters/jira/incidentCreator';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRecordStateStore } from '../adapters/sql/recordStateStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { createSqlSeedJobStore } from '../adapters/sql/seedJobStore';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../domain/rules/builtin';
import { createAuthorizer } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import type { Logger } from '../platform/logger';
import { createRecordSpace } from '../services/evidence/recordSpace';
import { createSeedService } from '../services/seed/seedService';
import { createRolesService } from '../services/settings/rolesService';
import { createSetupService } from '../services/settings/setupService';
import { createSqlClient } from './sql';

// Setup and Roles (F1.1 P1, F12), for Jira admins. Two surfaces serve them:
// the admin page that Jira's Manage apps opens as Get started and Configure,
// and the global page's Setup subpage, which every admin can find under Apps.
// Both resolvers register these same handlers, so the capability check is one
// piece of code: hiding a page is never the control.

const asUser: JiraRequest = (path, init) => api.asUser().requestJira(path, init);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const deny = () => Promise.resolve(false);
const site = () => ({});

/** The Setup and Roles callables, each checking on every call that the caller is a Jira admin. */
export function createAdminHandlers(logger: Logger) {
  const http = { logger };
  const sqlClient = createSqlClient();
  const mapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
  // Not cached: Setup is rarely used, and a Jira admin's status must be current.
  const access = createJiraAccessAdapter({
    requestJira: asUser,
    requestJiraAsApp: (path) => api.asApp().requestJira(path),
    mapping: async () => (await mapping.current())?.doc ?? null,
    http,
  });
  // The Regulatory Records space, as the app (ARCHITECTURE.md §15): Setup shows
  // where it stands, and a Jira admin may ask to be its admin (F7 C9).
  const recordSpace = createRecordSpace({
    confluence: createConfluenceAdapter({
      requestConfluence: (path, init) => api.asApp().requestConfluence(path, init),
      http,
      boundary: () => `clockwork-${randomUUID()}`,
    }),
    state: createSqlRecordStateStore({ client: sqlClient, now: nowIso }),
    roleMapping: async () => (await mapping.current())?.doc ?? null,
    now: nowIso,
  });
  const profiles = createSqlProfileStore({ client: sqlClient, sha256 });
  const catalogue = createSqlCatalogueStore({ client: sqlClient, sha256 });
  // The incident projects the admin can see (F12), read as the admin.
  const creator = createIncidentCreator({ requestJira: asUser, http });
  const setup = createSetupService({
    profiles,
    mapping,
    catalogue,
    regimes: BUILTIN_REGIMES,
    now: nowIso,
    record: () => recordSpace.siteView(),
    incidentProjects: () => creator.incidentProjects(),
  });
  // The Northwind demo (F12, ADR-38): the job is started here, as the admin, and
  // its steps run in the seed consumer as the app.
  const seed = createSeedService({
    jobs: createSqlSeedJobStore({ client: sqlClient, now: nowIso }),
    queue: createSeedQueue({ push: (event) => new Queue({ key: 'seed' }).push(event) }),
    incidentProjects: () => creator.incidentProjects(),
    profiles,
    catalogue,
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE },
    jira: createJiraRestAdapter({ requestJira: asUser, http }),
    serviceProjects: createServiceProjectAdapter({ requestJira: asUser, http }),
    setup,
    now: nowIso,
  });
  const roles = createRolesService({
    mapping,
    directory: createJiraDirectoryAdapter({ requestJira: asUser, http }),
    jira: createJiraRestAdapter({ requestJira: asUser, http }),
    sha256,
    now: nowIso,
  });
  const recordQueue = createRecordQueue({
    push: (event) => new Queue({ key: 'regulatory-record' }).push(event),
  });

  const defineHandler = createHandlerFactory({
    logger,
    authorizer: createAuthorizer({
      // Jira alone answers, so an unreadable mapping never locks admins out of the page that fixes it.
      'settings.manage': (caller) => access.jiraAdmin({ accountId: caller.accountId }),
      // Nothing else happens in Setup.
      'incident.view': deny,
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
      'settings.view': deny,
      'profile.edit': deny,
      'catalogue.edit': deny,
      'evidence.view': deny,
      'evidence.export': deny,
      'drill.run': deny,
      'portfolio.view': deny,
      // Awareness is recorded in the incident's panel (F13).
      'awareness.record': deny,
      'awareness.correct': deny,
    }),
    newRequestId: randomUUID,
    now: () => performance.now(),
  });

  return {
    'v2.setup.get': defineHandler({
      contract: contracts['v2.setup.get'],
      capability: 'settings.manage',
      scope: site,
      run: () => setup.get(),
    }),
    'v2.roles.get': defineHandler({
      contract: contracts['v2.roles.get'],
      capability: 'settings.manage',
      scope: site,
      run: () => roles.get(),
    }),
    'v2.roles.save': defineHandler({
      contract: contracts['v2.roles.save'],
      capability: 'settings.manage',
      scope: site,
      run: async ({ input, caller, requestId }) => {
        const saved = await roles.save(caller.accountId, input);
        // The Regulatory Records space follows the evidence roles' groups (F7 C2); the
        // mapping is saved either way, and the next record sync reads it.
        await recordQueue.readersChanged().catch(() => {
          logger.warn('record.schedule_failed', {
            component: 'record',
            requestId,
            outcome: 'unscheduled',
          });
        });
        return saved;
      },
    }),
    'v1.roles.searchPrincipals': defineHandler({
      contract: contracts['v1.roles.searchPrincipals'],
      capability: 'settings.manage',
      scope: site,
      run: ({ input }) => roles.search(input),
    }),
    // Adding the same admin twice ends the same way, so a retry needs no record of the key.
    'v1.record.grantAccess': defineHandler({
      contract: contracts['v1.record.grantAccess'],
      capability: 'settings.manage',
      scope: site,
      run: async ({ caller }) => {
        await recordSpace.grantAccess(caller.accountId);
        return setup.get();
      },
    }),
    'v1.seed.get': defineHandler({
      contract: contracts['v1.seed.get'],
      capability: 'settings.manage',
      scope: site,
      run: () => seed.get(),
    }),
    'v1.seed.start': defineHandler({
      contract: contracts['v1.seed.start'],
      capability: 'settings.manage',
      scope: site,
      run: ({ input, caller }) => seed.start(caller.accountId, input),
    }),
    'v1.seed.remove': defineHandler({
      contract: contracts['v1.seed.remove'],
      capability: 'settings.manage',
      scope: site,
      run: ({ input, caller }) => seed.remove(caller.accountId, input),
    }),
    // Jira creates the project as the admin, who becomes its lead; a retry finds it by its key.
    'v1.setup.createIncidentProject': defineHandler({
      contract: contracts['v1.setup.createIncidentProject'],
      capability: 'settings.manage',
      scope: site,
      run: ({ input, caller }) => seed.createIncidentProject(caller.accountId, input),
    }),
  } satisfies Record<AdminContractKey, unknown>;
}
