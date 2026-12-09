import { randomUUID } from 'node:crypto';
import api from '@forge/api';
import { contracts, parseAgentObligationId, type ObligationTargetInput } from '@clockwork/shared';
import { z } from 'zod';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import { createViewerAdapter } from '../adapters/jira/viewerAdapter';
import { asUser, createCoreServices } from '../composition/coreServices';
import { allows, type Capability } from '../domain/access/policy';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createActionFactory, forAutomation } from '../platform/actionInvocation';
import { createAuthorizer, type Policy } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { ValidationError } from '../platform/errors';
import type { RequestContext } from '../platform/requestContext';
import {
  createAgentService,
  type AgentIssue,
  type NoticeTarget,
} from '../services/agent/agentService';
import { AGENT_COPY } from '../services/agent/copy';
import { createBriefService } from '../services/brief/briefService';
import type { BriefSource } from '../domain/brief/brief';
import { createRegimeLibrary } from '../services/regimes/regimeLibrary';
import { createWallService } from '../services/wall/wallService';

// Composition root for the Rovo agent's actions and the MCP server's tools
// (F8, F9, ADR-37). They read through the panel's services, as the invoking
// user, so an answer can never say what the panel would not show that user.
// They export no files, so they pass no renderers.
const { logger, jira, access, incidents, profiles, catalogue, events, sha256, ...services } =
  createCoreServices();
const http = { logger };
const nowIso = () => new Date().toISOString();

const viewer = createViewerAdapter({ requestJira: asUser, http });

// ADR-46: the board is read as the caller; the comment is posted as the app,
// like escalations (ARCHITECTURE.md §15, "Post the regulatory brief"), only
// for a caller Jira lets comment on the issue.
const briefs = createBriefService({
  jira,
  clocks: services.clocks,
  awareness: services.awareness,
  profiles,
  incidents,
  events,
  comments: createCommentAdapter({
    requestJira: (path, init) => api.asApp().requestJira(path, init),
    http,
  }),
  mayComment: (issueKey) => viewer.canComment(issueKey),
  regimes: BUILTIN_REGIMES,
  sha256,
  newId: randomUUID,
  now: nowIso,
});

const agent = createAgentService({
  clocks: services.clocks,
  wall: createWallService({
    search: createIncidentSearchAdapter({ requestJira: asUser, http }),
    incidents,
    profiles,
    catalogue,
    jira,
    regimes: BUILTIN_REGIMES,
    now: nowIso,
  }),
  classification: services.classification,
  impact: services.impact,
  drafts: services.drafts,
  evidence: services.evidence,
  library: createRegimeLibrary({ regimes: BUILTIN_REGIMES, profiles, now: nowIso }),
  incidents,
  viewer,
  regimes: BUILTIN_REGIMES,
  now: nowIso,
});

const projectScope = z.object({ projectKey: z.string() });

/** The role policy the panel enforces, for the incident's project. */
const byRole =
  (capability: Capability): Policy =>
  async (caller, scope) => {
    const { projectKey } = projectScope.parse(scope);
    return allows(capability, await access.forProject({ accountId: caller.accountId, projectKey }));
  };
const allow = () => Promise.resolve(true);
const deny = () => Promise.resolve(false);

const defineAction = createActionFactory(
  createHandlerFactory({
    logger,
    authorizer: createAuthorizer({
      // Enforced by Jira: the incident is read as the user in scope, and the
      // wall searches as the user (F4.4 D4).
      'incident.view': allow,
      // The Regime Library is open to everyone on the site (F1.1 P1).
      'settings.view': allow,
      // The services check each obligation's own regime as well (F5 D6).
      'draft.view': byRole('draft.view'),
      'evidence.view': byRole('evidence.view'),
      // Only cw-propose-text writes, and only a proposal: the notice changes
      // when a person accepts it in the Drafts tab (F5.3, ADR-45). So it needs
      // the role that may write the notice; nothing else here edits.
      'draft.edit': byRole('draft.edit'),
      // No action decides, approves or files (ADR-37).
      'decision.record': deny,
      'clock.pauseExtend': deny,
      'obligation.addManual': deny,
      'submission.record': deny,
      'profile.useDemo': deny,
      'impact.edit': deny,
      // ADR-49: cw-propose-facts records proposals only; a person accepts each
      // in the Classify tab. It needs the role that may enter the facts.
      'facts.enter': byRole('facts.enter'),
      'draft.approve': deny,
      'evidence.export': deny,
      'settings.manage': deny,
      'profile.edit': deny,
      'catalogue.edit': deny,
      'portfolio.view': deny,
      // Awareness is recorded in the incident's panel (F13).
      'awareness.record': deny,
      'awareness.correct': deny,
      'drill.run': deny,
    }),
    newRequestId: randomUUID,
    now: () => performance.now(),
  }),
);

/**
 * api.md step 4: the incident key comes from the model, so the incident is
 * read as the caller before anything uses it. Jira answers 404 for an
 * incident they cannot browse, which the handler reports as NOT_FOUND.
 */
async function incidentOf(key: string) {
  const issue = await jira.getIssue(key);
  const found: AgentIssue = { id: issue.id, key: issue.key, summary: issue.summary };
  return { issue: found, issueKey: issue.key, projectKey: issue.projectKey };
}

/** The incident a payload names, else the one the user is viewing. */
async function named(ctx: RequestContext, key: string | undefined) {
  const chosen = key ?? ctx.currentIssue();
  if (chosen === null) throw new ValidationError(AGENT_COPY.errors.noIncident);
  return await incidentOf(chosen);
}

/** A notice by its id (which names its incident) or by the kind of notice. */
async function noticeScope(ctx: RequestContext, input: ObligationTargetInput) {
  const parsed =
    input.obligationId === undefined ? null : parseAgentObligationId(input.obligationId);
  const incident = await named(ctx, parsed?.issueKey ?? input.incidentKey);
  const target: NoticeTarget = parsed
    ? { obligationKey: parsed.obligationKey }
    : { kind: input.kind ?? '', regimeRef: input.regimeId };
  return { ...incident, target };
}

const incidentScope = (ctx: RequestContext, input: { readonly incidentKey?: string | undefined }) =>
  named(ctx, input.incidentKey);

export const listObligations = defineAction({
  contract: contracts['v1.agent.listObligations'],
  capability: 'incident.view',
  // Unlike the others, no key means every incident, even with one in view.
  scope: async (_ctx, input) =>
    input.incidentKey === undefined ? { issue: null } : await incidentOf(input.incidentKey),
  run: ({ scope, caller }) => agent.listObligations(caller.accountId, scope.issue),
});

export const explainRegime = defineAction({
  contract: contracts['v1.agent.explainRegime'],
  capability: 'settings.view',
  scope: async (_ctx, input) => ({
    incident: input.incidentKey === undefined ? null : await incidentOf(input.incidentKey),
  }),
  run: ({ scope, caller, input }) =>
    agent.explainRegime(caller.accountId, input.regimeId, scope.incident?.issue ?? null),
});

export const classificationStatus = defineAction({
  contract: contracts['v1.agent.classificationStatus'],
  capability: 'incident.view',
  scope: incidentScope,
  run: ({ scope, caller }) => agent.classificationStatus(caller.accountId, scope.issue),
});

// F13: the review the panel shows, read as the user; recording stays in the panel.
export const awarenessCheck = defineAction({
  contract: contracts['v1.agent.awarenessCheck'],
  capability: 'incident.view',
  scope: async (ctx, input) => ({
    ...(await incidentScope(ctx, input)),
    site: { cloudId: ctx.cloudId, siteUrl: ctx.siteUrl },
  }),
  run: ({ scope, caller }) => services.awareness.get(scope.issueKey, caller.accountId, scope.site),
});

export const impactSummary = defineAction({
  contract: contracts['v1.agent.impactSummary'],
  capability: 'incident.view',
  scope: incidentScope,
  run: ({ scope, caller }) => agent.impactSummary(caller.accountId, scope.issue),
});

export const whatChanged = defineAction({
  contract: contracts['v1.agent.whatChanged'],
  capability: 'draft.view',
  scope: noticeScope,
  run: ({ scope, caller }) => agent.whatChanged(caller.accountId, scope.issue, scope.target),
});

export const draftNotification = defineAction({
  contract: contracts['v1.agent.draftNotification'],
  capability: 'draft.view',
  scope: noticeScope,
  run: ({ scope, caller }) => agent.draftNotification(caller.accountId, scope.issue, scope.target),
});

export const proposeText = defineAction({
  contract: contracts['v1.agent.proposeText'],
  capability: 'draft.edit',
  scope: noticeScope,
  run: ({ scope, caller, input }) =>
    agent.proposeText(caller.accountId, scope.issue, scope.target, {
      fieldId: input.fieldId,
      text: input.text,
      basis: input.basis ?? null,
    }),
});

// ADR-49: fact values read in the incident, each quote checked as the user.
export const proposeFacts = defineAction({
  contract: contracts['v1.agent.proposeFacts'],
  capability: 'facts.enter',
  scope: incidentScope,
  run: ({ scope, caller, input }) =>
    agent.proposeFacts(caller.accountId, scope.issue, input.proposals),
});

/**
 * ADR-46: the brief repeats what the caller's board shows, so seeing the
 * incident is enough; Jira refuses one they cannot browse. Each caller has
 * its own action, so the evidence says truly whether the agent or a rule asked.
 */
const postBriefFrom = (source: BriefSource) =>
  defineAction({
    contract: contracts['v1.agent.postBrief'],
    capability: 'incident.view',
    scope: async (ctx, input) => ({
      ...(await incidentScope(ctx, input)),
      site: { cloudId: ctx.cloudId, siteUrl: ctx.siteUrl },
    }),
    run: ({ scope, caller }) =>
      briefs.post({ issueKey: scope.issueKey, actor: caller.accountId, source, site: scope.site }),
  });

export const postBrief = postBriefFrom('agent');

/** Jira Automation runs it as the user of the rule's connection (ADR-46). */
export const postBriefFromRule = forAutomation(postBriefFrom('automation'));

export const evidencePack = defineAction({
  contract: contracts['v1.agent.evidencePack'],
  capability: 'evidence.view',
  scope: incidentScope,
  run: ({ scope, caller }) => agent.evidencePack(caller.accountId, scope.issue),
});
