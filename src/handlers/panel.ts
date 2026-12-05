import { createHash, randomUUID } from 'node:crypto';
import { contracts, type PanelContractKey } from '@clockwork/shared';
import api from '@forge/api';
import { Queue } from '@forge/events';
import { publish } from '@forge/realtime';
import Resolver from '@forge/resolver';
import sql from '@forge/sql';
import { z } from 'zod';
import { createRecordQueue } from '../adapters/events/recordQueue';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createCachedAccess } from '../adapters/jira/cachedAccess';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createBoardEvents } from '../adapters/realtime/boardEvents';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import { createOrganizationsAdapter } from '../adapters/jira/organizationsAdapter';
import { createEvidencePdf } from '../adapters/pdf/evidencePdf';
import { createNoticePdf } from '../adapters/pdf/noticePdf';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRecordStateStore } from '../adapters/sql/recordStateStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { createZipArchive } from '../adapters/zip/zipArchive';
import { allows, type Capability } from '../domain/access/policy';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_LINKS,
  DEMO_PROFILE,
} from '../domain/rules/builtin';
import { createAuthorizer, type Policy } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import type { RequestContext } from '../platform/requestContext';
import { createClassifyService } from '../services/classify/classifyService';
import { createClockService } from '../services/clocks/clockService';
import { createDraftService } from '../services/drafts/draftService';
import { createEvidenceService } from '../services/evidence/evidenceService';
import { recordStatusOf } from '../services/evidence/recordService';
import { withRecordSync } from '../services/evidence/recordTrigger';
import { createImpactService } from '../services/impact/impactService';

// Composition root for the issue panel: dependencies are built once per
// function instance and injected, so nothing below this file touches Forge directly.
// The Rovo actions (handlers/agent.ts) read through the same services.
const logger = createLogger();
const http = { logger };
const asUser = (
  path: Parameters<ReturnType<typeof api.asUser>['requestJira']>[0],
  init?: Parameters<ReturnType<typeof api.asUser>['requestJira']>[1],
) => api.asUser().requestJira(path, init);
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

export const jira = createJiraRestAdapter({ requestJira: asUser, http });
const sqlClient = createForgeSqlClient(sql);
const roleMapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
export const access = createCachedAccess(
  createJiraAccessAdapter({
    requestJira: asUser,
    // ARCHITECTURE.md §15: who is in a mapped project role or group, which a caller may not read.
    requestJiraAsApp: (path) => api.asApp().requestJira(path),
    mapping: async () => (await roleMapping.current())?.doc ?? null,
    http,
  }),
  { ttlMs: 5 * 60_000, now: () => Date.now() },
);
const recordQueue = createRecordQueue({
  push: (event) => new Queue({ key: 'regulatory-record' }).push(event),
});
const recordState = createSqlRecordStateStore({ client: sqlClient, now: nowIso });
// Every change that lands schedules the incident's Confluence record (F7 C4).
export const incidents = withRecordSync(
  createSqlIncidentStore({ client: sqlClient, sha256 }),
  recordQueue,
  logger,
);
export const profiles = createSqlProfileStore({ client: sqlClient, sha256 });
const events = createBoardEvents({ publish, logger });
export const catalogue = createSqlCatalogueStore({ client: sqlClient, sha256 });
const organizations = createOrganizationsAdapter({
  requestJira: asUser,
  http,
  now: () => performance.now(),
  // The Organizations field id is site configuration; an hour keeps a panel open to one request.
  fieldTtlMs: 60 * 60_000,
});
export const classification = createClassifyService({
  jira,
  incidents,
  profiles,
  catalogue,
  organizations,
  access,
  regimes: BUILTIN_REGIMES,
  now: nowIso,
  sha256,
  events,
});
export const clocks = createClockService({
  jira,
  incidents,
  profiles,
  access,
  regimes: BUILTIN_REGIMES,
  catalogue,
  grounds: (issueKey, accountId, regimeId, entityIds) =>
    classification.basis(issueKey, accountId, regimeId, entityIds),
  now: nowIso,
  newId: randomUUID,
  sha256,
  events,
});
export const impact = createImpactService({
  jira,
  incidents,
  profiles,
  catalogue,
  organizations,
  serviceDesk: organizations,
  access,
  regimes: BUILTIN_REGIMES,
  demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE, ...DEMO_LINKS },
  now: nowIso,
  sha256,
  events,
});

const PRODUCER = 'Clockwork for Jira Service Management';
const noticeRenderer = createNoticePdf({ producer: PRODUCER });

export const drafts = createDraftService({
  jira,
  incidents,
  profiles,
  catalogue,
  organizations,
  access,
  regimes: BUILTIN_REGIMES,
  templates: BUILTIN_TEMPLATES,
  renderer: noticeRenderer,
  now: nowIso,
  newId: randomUUID,
  sha256,
  events,
  // A request for approval comes from Clockwork, not the person (ARCHITECTURE.md §15).
  comments: createCommentAdapter({
    requestJira: (path, init) => api.asApp().requestJira(path, init),
    http,
  }),
});

export const evidence = createEvidenceService({
  jira,
  incidents,
  profiles,
  catalogue,
  organizations,
  access,
  regimes: BUILTIN_REGIMES,
  templates: BUILTIN_TEMPLATES,
  noticeRenderer,
  recordRenderer: createEvidencePdf({ producer: PRODUCER }),
  archive: createZipArchive(),
  recordStatus: (issueId, headSeq) => recordStatusOf(recordState, issueId, headSeq),
  recordQueue,
  sha256Bytes: (bytes) => createHash('sha256').update(bytes).digest('hex'),
  now: nowIso,
  newId: randomUUID,
  sha256,
  events,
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
    'impact.edit': byRole('impact.edit'),
    'facts.enter': byRole('facts.enter'),
    'draft.view': byRole('draft.view'),
    'draft.edit': byRole('draft.edit'),
    'draft.approve': byRole('draft.approve'),
    // Settings live on the admin and global pages, never in an incident (F1.1 P1).
    'settings.manage': () => Promise.resolve(false),
    'settings.view': () => Promise.resolve(false),
    'profile.edit': () => Promise.resolve(false),
    'catalogue.edit': () => Promise.resolve(false),
    'evidence.view': byRole('evidence.view'),
    'evidence.export': byRole('evidence.export'),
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
  'v1.impact.get': defineHandler({
    contract: contracts['v1.impact.get'],
    capability: 'incident.view',
    scope: issueScope,
    run: ({ scope, caller }) => impact.get(scope.issueKey, caller.accountId),
  }),
  'v1.impact.setServices': defineHandler({
    contract: contracts['v1.impact.setServices'],
    capability: 'impact.edit',
    scope: issueScope,
    run: ({ scope, caller, input }) => impact.setServices(scope.issueKey, caller.accountId, input),
  }),
  'v1.impact.loadDemo': defineHandler({
    contract: contracts['v1.impact.loadDemo'],
    capability: 'profile.useDemo',
    scope: issueScope,
    run: ({ scope, caller, input }) => impact.loadDemo(scope.issueKey, caller.accountId, input),
  }),
  'v1.classify.get': defineHandler({
    contract: contracts['v1.classify.get'],
    capability: 'incident.view',
    scope: issueScope,
    run: ({ scope, caller }) => classification.get(scope.issueKey, caller.accountId),
  }),
  'v1.facts.record': defineHandler({
    contract: contracts['v1.facts.record'],
    capability: 'facts.enter',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      classification.recordFact(scope.issueKey, caller.accountId, input),
  }),
  // Drafts: the role check here admits anyone who may draft some notice; the
  // service checks each obligation's own regime (F5 D6).
  'v1.drafts.get': defineHandler({
    contract: contracts['v1.drafts.get'],
    capability: 'draft.view',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      drafts.get(scope.issueKey, caller.accountId, input.obligationKey),
  }),
  'v1.drafts.save': defineHandler({
    contract: contracts['v1.drafts.save'],
    capability: 'draft.edit',
    scope: issueScope,
    run: ({ scope, caller, input }) => drafts.save(scope.issueKey, caller.accountId, input),
  }),
  'v1.drafts.compare': defineHandler({
    contract: contracts['v1.drafts.compare'],
    capability: 'draft.view',
    scope: issueScope,
    run: ({ scope, caller, input }) => drafts.compare(scope.issueKey, caller.accountId, input),
  }),
  // Admits anyone who may draft some notice; the service checks the role the
  // obligation's rule requires, and four-eyes (F6 A2, A3).
  'v1.drafts.approve': defineHandler({
    contract: contracts['v1.drafts.approve'],
    capability: 'draft.approve',
    scope: issueScope,
    run: ({ scope, caller, input }) => drafts.approve(scope.issueKey, caller.accountId, input),
  }),
  // Only the approver may take an approval back; the service checks whose it is (F6.2 R1).
  'v1.drafts.withdrawApproval': defineHandler({
    contract: contracts['v1.drafts.withdrawApproval'],
    capability: 'draft.approve',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      drafts.withdrawApproval(scope.issueKey, caller.accountId, input),
  }),
  // Anyone who may draft the notice may ask for its approval (F6.2 R2).
  'v1.drafts.requestApproval': defineHandler({
    contract: contracts['v1.drafts.requestApproval'],
    capability: 'draft.edit',
    scope: issueScope,
    run: async ({ scope, caller, input, requestId }) => {
      const answer = await drafts.requestApproval(scope.issueKey, caller.accountId, input);
      // The request is recorded either way; a refused comment is worth an alert (F6.2 R4).
      if (!answer.notified) {
        logger.warn('drafts.request_unposted', {
          component: 'drafts',
          requestId,
          issueKey: scope.issueKey,
          outcome: 'unposted',
        });
      }
      return answer;
    },
  }),
  // A download is a view of a saved version: anyone who may read the draft may take it (F5.2 E1).
  'v1.drafts.export': defineHandler({
    contract: contracts['v1.drafts.export'],
    capability: 'draft.view',
    scope: issueScope,
    run: ({ scope, caller, input }) => drafts.export(scope.issueKey, caller.accountId, input),
  }),
  // The Evidence tab and pack (F7): the evidence roles, checked again by the service.
  'v1.evidence.get': defineHandler({
    contract: contracts['v1.evidence.get'],
    capability: 'evidence.view',
    scope: issueScope,
    run: ({ scope, caller }) => evidence.get(scope.issueKey, caller.accountId),
  }),
  'v1.evidence.verify': defineHandler({
    contract: contracts['v1.evidence.verify'],
    capability: 'evidence.view',
    scope: issueScope,
    run: async ({ scope, caller, requestId }) => {
      const check = await evidence.verify(scope.issueKey, caller.accountId);
      // A broken chain means stored evidence changed: worth an alert (F7 V7).
      if (check.status === 'broken') {
        logger.error('evidence.chain_broken', {
          component: 'evidence',
          requestId,
          issueKey: scope.issueKey,
          outcome: check.reason,
        });
      }
      return check;
    },
  }),
  'v1.evidence.exportPack': defineHandler({
    contract: contracts['v1.evidence.exportPack'],
    capability: 'evidence.export',
    scope: issueScope,
    run: ({ scope, caller, input }) => evidence.exportPack(scope.issueKey, caller.accountId, input),
  }),
  'v1.evidence.syncRecord': defineHandler({
    contract: contracts['v1.evidence.syncRecord'],
    capability: 'evidence.view',
    scope: issueScope,
    run: ({ scope, caller }) => evidence.syncRecord(scope.issueKey, caller.accountId),
  }),
} satisfies Record<PanelContractKey, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
