import { createHash, randomUUID } from 'node:crypto';
import { contracts, type AdminContractKey } from '@clockwork/shared';
import api from '@forge/api';
import Resolver from '@forge/resolver';
import sql from '@forge/sql';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createJiraDirectoryAdapter } from '../adapters/jira/directoryAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createAuthorizer } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import { createRolesService } from '../services/settings/rolesService';
import { createSetupService } from '../services/settings/setupService';

// Composition root for the admin page in Jira settings (F1.1 P1): Setup and
// Roles, for Jira admins. Jira shows the page only to them; this resolver
// checks again on every call, because hiding a page is never the control.
const logger = createLogger();
const http = { logger };
const asUser: JiraRequest = (path, init) => api.asUser().requestJira(path, init);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const sqlClient = createForgeSqlClient(sql);
const mapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
// Not cached: the admin page is rarely used, and a Jira admin's status must be current.
const access = createJiraAccessAdapter({
  requestJira: asUser,
  requestJiraAsApp: (path) => api.asApp().requestJira(path),
  mapping: async () => (await mapping.current())?.doc ?? null,
  http,
});
const setup = createSetupService({
  profiles: createSqlProfileStore({ client: sqlClient, sha256 }),
  mapping,
  catalogue: createSqlCatalogueStore({ client: sqlClient, sha256 }),
  regimes: BUILTIN_REGIMES,
  now: nowIso,
});
const roles = createRolesService({
  mapping,
  directory: createJiraDirectoryAdapter({ requestJira: asUser, http }),
  jira: createJiraRestAdapter({ requestJira: asUser, http }),
  sha256,
  now: nowIso,
});

const deny = () => Promise.resolve(false);

const defineHandler = createHandlerFactory({
  logger,
  authorizer: createAuthorizer({
    // Jira alone answers, so an unreadable mapping never locks admins out of the page that fixes it.
    'settings.manage': (caller) => access.jiraAdmin({ accountId: caller.accountId }),
    // Nothing else happens in Jira settings.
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
  }),
  newRequestId: randomUUID,
  now: () => performance.now(),
});

const site = () => ({});

const handlers = {
  'v1.setup.get': defineHandler({
    contract: contracts['v1.setup.get'],
    capability: 'settings.manage',
    scope: site,
    run: () => setup.get(),
  }),
  'v1.roles.get': defineHandler({
    contract: contracts['v1.roles.get'],
    capability: 'settings.manage',
    scope: site,
    run: () => roles.get(),
  }),
  'v1.roles.save': defineHandler({
    contract: contracts['v1.roles.save'],
    capability: 'settings.manage',
    scope: site,
    run: ({ input, caller }) => roles.save(caller.accountId, input),
  }),
  'v1.roles.searchPrincipals': defineHandler({
    contract: contracts['v1.roles.searchPrincipals'],
    capability: 'settings.manage',
    scope: site,
    run: ({ input }) => roles.search(input),
  }),
} satisfies Record<AdminContractKey, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
