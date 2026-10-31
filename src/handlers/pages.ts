import { createHash, randomUUID } from 'node:crypto';
import { contracts, type PageContractKey } from '@clockwork/shared';
import api from '@forge/api';
import Resolver from '@forge/resolver';
import sql from '@forge/sql';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createAuthorizer } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import { createWallService } from '../services/wall/wallService';

// Composition root for the full-page surfaces: the project page and the global
// page's Obligations wall (F4.4). Every Jira read is as the user, so Jira itself
// returns only the incidents the caller may open (F4.4 D4).
const logger = createLogger();
const http = { logger };
const asUser: JiraRequest = (path, init) => api.asUser().requestJira(path, init);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const sqlClient = createForgeSqlClient(sql);
const wall = createWallService({
  search: createIncidentSearchAdapter({ requestJira: asUser, http }),
  incidents: createSqlIncidentStore({ client: sqlClient, sha256 }),
  profiles: createSqlProfileStore({ client: sqlClient, now: nowIso }),
  catalogue: createSqlCatalogueStore({ client: sqlClient, now: nowIso }),
  jira: createJiraRestAdapter({ requestJira: asUser, http }),
  regimes: BUILTIN_REGIMES,
  now: nowIso,
});

const deny = () => Promise.resolve(false);

const defineHandler = createHandlerFactory({
  logger,
  authorizer: createAuthorizer({
    // Enforced by Jira itself: incidents are searched as the user (F4.4 D4).
    'incident.view': () => Promise.resolve(true),
    // These pages only read; every action happens in the incident's panel.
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
  }),
  newRequestId: randomUUID,
  now: () => performance.now(),
});

const handlers = {
  'v1.wall.get': defineHandler({
    contract: contracts['v1.wall.get'],
    capability: 'incident.view',
    scope: (ctx) => ({ projectKey: ctx.pageProject() }),
    run: ({ scope }) => wall.get(scope.projectKey),
  }),
} satisfies Record<PageContractKey, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
