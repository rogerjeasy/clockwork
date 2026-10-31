import { createHash, randomUUID } from 'node:crypto';
import { contracts, type PageContractKey } from '@clockwork/shared';
import api from '@forge/api';
import Resolver from '@forge/resolver';
import sql from '@forge/sql';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createCachedAccess } from '../adapters/jira/cachedAccess';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { allows } from '../domain/access/policy';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createAuthorizer } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import { createProfileService } from '../services/profile/profileService';
import { createWallService } from '../services/wall/wallService';

// Composition root for the full-page surfaces: the project page, and the global
// page's Obligations wall and Entity profile (F4.4, F1.1). Every Jira read is
// as the user, so Jira itself returns only the incidents the caller may open
// (F4.4 D4).
const logger = createLogger();
const http = { logger };
const asUser: JiraRequest = (path, init) => api.asUser().requestJira(path, init);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const sqlClient = createForgeSqlClient(sql);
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

const wall = createWallService({
  search,
  incidents,
  profiles,
  catalogue: createSqlCatalogueStore({ client: sqlClient, now: nowIso }),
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

const deny = () => Promise.resolve(false);
const allow = () => Promise.resolve(true);

const defineHandler = createHandlerFactory({
  logger,
  authorizer: createAuthorizer({
    // Enforced by Jira itself: incidents are searched as the user (F4.4 D4).
    'incident.view': allow,
    'profile.view': allow,
    // Site-wide: Jira admins and Compliance Owners granted through a group (F1.1 P2).
    'profile.edit': async (caller) =>
      allows('profile.edit', {
        ...(await access.forSite({ accountId: caller.accountId })),
        canEditIssues: false,
      }),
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
    capability: 'profile.view',
    scope: site,
    run: ({ caller }) => profile.get(caller.accountId),
  }),
  'v1.profile.review': defineHandler({
    contract: contracts['v1.profile.review'],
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
  'v1.profile.history': defineHandler({
    contract: contracts['v1.profile.history'],
    capability: 'profile.view',
    scope: site,
    run: () => profile.history(),
  }),
} satisfies Record<PageContractKey, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
