import { createHash, randomUUID } from 'node:crypto';
import { contracts } from '@clockwork/shared';
import api from '@forge/api';
import { publish } from '@forge/realtime';
import Resolver from '@forge/resolver';
import sql from '@forge/sql';
import { z } from 'zod';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createCachedAccess } from '../adapters/jira/cachedAccess';
import { createBoardEvents } from '../adapters/realtime/boardEvents';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { allows, type Capability } from '../domain/access/policy';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../domain/rules/builtin';
import { createAuthorizer, type Policy } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import type { RequestContext } from '../platform/requestContext';
import { createClockService } from '../services/clocks/clockService';

// Composition root for the issue panel: dependencies are built once per
// function instance and injected, so nothing below this file touches Forge directly.
const logger = createLogger();
const http = { logger };
const asUser = (path: Parameters<ReturnType<typeof api.asUser>['requestJira']>[0]) =>
  api.asUser().requestJira(path);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const jira = createJiraRestAdapter({ requestJira: asUser, http });
const access = createCachedAccess(createJiraAccessAdapter({ requestJira: asUser, http }), {
  ttlMs: 5 * 60_000,
  now: () => Date.now(),
});
const sqlClient = createForgeSqlClient(sql);
const clocks = createClockService({
  jira,
  incidents: createSqlIncidentStore({ client: sqlClient, sha256 }),
  profiles: createSqlProfileStore({ client: sqlClient, now: nowIso }),
  access,
  regimes: BUILTIN_REGIMES,
  demoProfile: DEMO_PROFILE,
  now: nowIso,
  newId: randomUUID,
  sha256,
  events: createBoardEvents({ publish, logger }),
});

const projectScope = z.object({ projectKey: z.string() });

/** Checks a role-based capability with the same policy the board uses to offer actions. */
const byRole =
  (capability: Capability): Policy =>
  async (caller, scope) => {
    const { projectKey } = projectScope.parse(scope);
    return allows(capability, await access.forProject({ accountId: caller.accountId, projectKey }));
  };

const defineHandler = createHandlerFactory({
  logger,
  authorizer: createAuthorizer({
    // Enforced by Jira itself: every read goes through asUser(), and Jira answers
    // 404 when the caller cannot browse the issue.
    'incident.view': () => Promise.resolve(true),
    'decision.record': byRole('decision.record'),
    'clock.pauseExtend': byRole('clock.pauseExtend'),
    'obligation.addManual': byRole('obligation.addManual'),
    'submission.record': byRole('submission.record'),
    'profile.useDemo': byRole('profile.useDemo'),
  }),
  newRequestId: randomUUID,
  now: () => performance.now(),
});

const issueScope = (ctx: RequestContext) => ({
  issueKey: ctx.issueKey(),
  projectKey: ctx.projectKey(),
});

const handlers = {
  'v1.clocks.getBoard': defineHandler({
    contract: contracts['v1.clocks.getBoard'],
    capability: 'incident.view',
    scope: issueScope,
    run: ({ scope, caller }) => clocks.getBoard(scope.issueKey, caller.accountId),
  }),
  'v1.decisions.record': defineHandler({
    contract: contracts['v1.decisions.record'],
    capability: 'decision.record',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      clocks.recordDecision(scope.issueKey, caller.accountId, input),
  }),
  'v1.clocks.pause': defineHandler({
    contract: contracts['v1.clocks.pause'],
    capability: 'clock.pauseExtend',
    scope: issueScope,
    run: ({ scope, caller, input }) => clocks.pause(scope.issueKey, caller.accountId, input),
  }),
  'v1.clocks.resume': defineHandler({
    contract: contracts['v1.clocks.resume'],
    capability: 'clock.pauseExtend',
    scope: issueScope,
    run: ({ scope, caller, input }) => clocks.resume(scope.issueKey, caller.accountId, input),
  }),
  'v1.clocks.extend': defineHandler({
    contract: contracts['v1.clocks.extend'],
    capability: 'clock.pauseExtend',
    scope: issueScope,
    run: ({ scope, caller, input }) => clocks.extend(scope.issueKey, caller.accountId, input),
  }),
  'v1.obligations.addManual': defineHandler({
    contract: contracts['v1.obligations.addManual'],
    capability: 'obligation.addManual',
    scope: issueScope,
    run: ({ scope, caller, input }) => clocks.addManual(scope.issueKey, caller.accountId, input),
  }),
  'v1.obligations.recordSubmission': defineHandler({
    contract: contracts['v1.obligations.recordSubmission'],
    // The obligation's regime decides who may file it; the service checks that.
    capability: 'submission.record',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      clocks.recordSubmission(scope.issueKey, caller.accountId, input),
  }),
  'v1.profile.useDemo': defineHandler({
    contract: contracts['v1.profile.useDemo'],
    capability: 'profile.useDemo',
    scope: issueScope,
    run: ({ scope, caller }) => clocks.useDemoProfile(scope.issueKey, caller.accountId),
  }),
} satisfies Record<keyof typeof contracts, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
