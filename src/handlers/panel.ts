import { randomUUID } from 'node:crypto';
import { contracts, type PanelContractKey } from '@clockwork/shared';
import Resolver from '@forge/resolver';
import { z } from 'zod';
import { createEvidencePdf } from '../adapters/pdf/evidencePdf';
import { createNoticePdf } from '../adapters/pdf/noticePdf';
import { createZipArchive } from '../adapters/zip/zipArchive';
import { createCoreServices } from '../composition/coreServices';
import { allows, type Capability } from '../domain/access/policy';
import { createAuthorizer, type Policy } from '../platform/capabilities';
import { PRODUCER } from '../composition/product';
import { createHandlerFactory } from '../platform/defineHandler';
import type { RequestContext } from '../platform/requestContext';

// Composition root for the issue panel: the incident services come from the
// shared composition (also the Rovo actions'), with the panel's exporters.
const { logger, access, classification, recurring, clocks, impact, drafts, evidence, awareness } =
  createCoreServices({
    notice: createNoticePdf({ producer: PRODUCER }),
    record: createEvidencePdf({ producer: PRODUCER }),
    archive: createZipArchive(),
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
    // Drills start from the global page's Drills route (F10).
    'drill.run': () => Promise.resolve(false),
    // Across incidents, on the global page (F11).
    'portfolio.view': () => Promise.resolve(false),
    // F13: the service asks for `awareness.correct` once a decision rests on awareness.
    'awareness.record': byRole('awareness.record'),
    'awareness.correct': byRole('awareness.correct'),
  }),
  newRequestId: randomUUID,
  now: () => performance.now(),
});

const issueScope = (ctx: RequestContext) => ({
  issueKey: ctx.issueKey(),
  projectKey: ctx.projectKey(),
});

/** The issue plus the site it lives on, which awareness sources are addressed by (F13). */
const siteScope = (ctx: RequestContext) => ({
  ...issueScope(ctx),
  site: { cloudId: ctx.cloudId, siteUrl: ctx.siteUrl },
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
  // ADR-54: only incidents the caller can open are compared, read as the caller.
  'v1.classify.recurring': defineHandler({
    contract: contracts['v1.classify.recurring'],
    capability: 'incident.view',
    scope: issueScope,
    run: ({ scope, caller }) => recurring.get(scope.issueKey, caller.accountId),
  }),
  'v1.facts.record': defineHandler({
    contract: contracts['v1.facts.record'],
    capability: 'facts.enter',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      classification.recordFact(scope.issueKey, caller.accountId, input),
  }),
  // ADR-49: the person who may enter a fact may also turn an agent's proposal for it down.
  'v1.facts.dismissProposal': defineHandler({
    contract: contracts['v1.facts.dismissProposal'],
    capability: 'facts.enter',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      classification.dismissProposal(scope.issueKey, caller.accountId, input),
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
  'v1.drafts.dismissProposal': defineHandler({
    contract: contracts['v1.drafts.dismissProposal'],
    capability: 'draft.edit',
    scope: issueScope,
    run: ({ scope, caller, input }) =>
      drafts.dismissProposal(scope.issueKey, caller.accountId, input),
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
    // The service raises the alert for a broken chain (F7 V7).
    run: ({ scope, caller }) => evidence.verify(scope.issueKey, caller.accountId),
  }),
  // The supervisor's replay (F7.4): read-only, for whoever may read the evidence.
  'v1.evidence.replay': defineHandler({
    contract: contracts['v1.evidence.replay'],
    capability: 'evidence.view',
    scope: issueScope,
    run: ({ scope, caller }) => evidence.replay(scope.issueKey, caller.accountId),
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
  // F13 Awareness forensics: anyone who can browse the incident sees its signs;
  // recording is a legal action whose finer rules the service checks.
  'v1.awareness.get': defineHandler({
    contract: contracts['v1.awareness.get'],
    capability: 'incident.view',
    scope: siteScope,
    run: ({ scope, caller }) => awareness.get(scope.issueKey, caller.accountId, scope.site),
  }),
  'v1.awareness.record': defineHandler({
    contract: contracts['v1.awareness.record'],
    capability: 'awareness.record',
    scope: siteScope,
    run: ({ scope, caller, input }) =>
      awareness.record(scope.issueKey, caller.accountId, scope.site, input),
  }),
} satisfies Record<PanelContractKey, unknown>;

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
