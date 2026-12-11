import { createHash, randomUUID } from 'node:crypto';
import api, { NeedsAuthenticationError } from '@forge/api';
import { Queue } from '@forge/events';
import { publish } from '@forge/realtime';
import type { ConfluenceRequest } from '../adapters/confluence/confluenceAdapter';
import { createRecordQueue } from '../adapters/events/recordQueue';
import { createJiraAccessAdapter } from '../adapters/jira/accessAdapter';
import { createCachedAccess } from '../adapters/jira/cachedAccess';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import { createIncidentTextAdapter } from '../adapters/jira/incidentTextAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import { createOrganizationsAdapter } from '../adapters/jira/organizationsAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createBoardEvents } from '../adapters/realtime/boardEvents';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRecordStateStore } from '../adapters/sql/recordStateStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_LINKS,
  DEMO_PROFILE,
} from '../domain/rules/builtin';
import { consentRefusal, watchConsent } from '../platform/consent';
import { createLogger, type Logger } from '../platform/logger';
import type { ArchivePort, EvidenceRendererPort } from '../ports/evidencePack';
import type { NoticeRendererPort } from '../ports/noticeRenderer';
import { createClassifyService } from '../services/classify/classifyService';
import { createRecurringService } from '../services/classify/recurringService';
import { createClockService } from '../services/clocks/clockService';
import { createDraftService } from '../services/drafts/draftService';
import { createEvidenceService } from '../services/evidence/evidenceService';
import { recordStatusOf } from '../services/evidence/recordService';
import { withRecordSync } from '../services/evidence/recordTrigger';
import { withJqlSync } from '../services/jql/jqlTrigger';
import { createImpactService } from '../services/impact/impactService';
import { createAwarenessService } from '../services/awareness/awarenessService';
import { createAlertSignals } from '../adapters/signals/alertSignals';
import { createConfluenceSignals } from '../adapters/signals/confluenceSignals';
import { createGraphSignals } from '../adapters/signals/graphSignals';
import { createJiraSignals } from '../adapters/signals/jiraSignals';
import { createJql } from './jql';
import { createSqlClient } from './sql';

// The incident services every surface that reads or acts on an incident
// shares: the issue panel and the Rovo actions (ADR-37). Built once per
// function instance, as the user for every Jira read. Files are rendered only
// by the surfaces that export them, which pass their renderers in, so the
// agent's functions never load the PDF code.

/** What renders exported files: the panel's notice and evidence exports. */
export interface Renderers {
  readonly notice: NoticeRendererPort;
  readonly record: EvidenceRendererPort;
  readonly archive: ArchivePort;
}

export type CoreServices = ReturnType<typeof build>;

/** Every Jira read as the user; inside an action, a refusal for want of consent says so. */
export const asUser: JiraRequest = watchConsent(
  (path, init) => api.asUser().requestJira(path, init),
  (error) => error instanceof NeedsAuthenticationError,
);
// Inside Custom UI's 25 s invoke limit with room for the incident read; a slower source is listed as unavailable.
const AWARENESS_BUDGET_MS = 4_000;
const isNeedsAuthentication = (error: unknown) => error instanceof NeedsAuthenticationError;
// The awareness sources, as the user: a scope the person has not allowed yet is
// "not allowed", never an outage, and is not retried (ADR-44).
const signalsAsUser: JiraRequest = consentRefusal(
  (path, init) => api.asUser().requestJira(path, init),
  isNeedsAuthentication,
);
const confluenceSignalsAsUser: ConfluenceRequest = consentRefusal(
  (path, init) => api.asUser().requestConfluence(path, init),
  isNeedsAuthentication,
);
// A ticket raised minutes after its alert is normal practice, not late awareness.
const AWARENESS_THRESHOLD_MINUTES = 5;
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

function build(renderers: Renderers, logger: Logger) {
  const http = { logger };
  const jira = createJiraRestAdapter({ requestJira: asUser, http });
  const sqlClient = createSqlClient();
  const roleMapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
  const access = createCachedAccess(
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
  // Every change that lands schedules the incident's Confluence record (F7 C4)
  // and brings its state in JQL up to date (ADR-48).
  const incidents = withJqlSync(
    withRecordSync(createSqlIncidentStore({ client: sqlClient, sha256 }), recordQueue, logger),
    createJql({ client: sqlClient, logger, sha256, now: nowIso }),
  );
  const profiles = createSqlProfileStore({ client: sqlClient, sha256 });
  const events = createBoardEvents({ publish, logger });
  const catalogue = createSqlCatalogueStore({ client: sqlClient, sha256 });
  const organizations = createOrganizationsAdapter({
    requestJira: asUser,
    http,
    now: () => performance.now(),
    // The Organizations field id is site configuration; an hour keeps a panel open to one request.
    fieldTtlMs: 60 * 60_000,
  });
  const common = {
    jira,
    incidents,
    profiles,
    catalogue,
    access,
    regimes: BUILTIN_REGIMES,
    now: nowIso,
    sha256,
    events,
  };
  const classification = createClassifyService({
    ...common,
    organizations,
    // ADR-49: a fact proposal's quote is checked against what the caller can read.
    incidentText: createIncidentTextAdapter({ requestJira: asUser, http }),
    newId: randomUUID,
  });
  // ADR-54: the other incidents a recurring assessment compares are searched as the caller.
  const recurring = createRecurringService({
    ...common,
    organizations,
    history: createIncidentSearchAdapter({ requestJira: asUser, http }),
  });
  const clocks = createClockService({
    ...common,
    grounds: (issueKey, accountId, regimeId, entityIds) =>
      classification.basis(issueKey, accountId, regimeId, entityIds),
    newId: randomUUID,
  });
  const impact = createImpactService({
    ...common,
    organizations,
    serviceDesk: organizations,
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE, ...DEMO_LINKS },
  });
  const drafts = createDraftService({
    ...common,
    organizations,
    templates: BUILTIN_TEMPLATES,
    renderer: renderers.notice,
    newId: randomUUID,
    // A request for approval comes from Clockwork, not the person (ARCHITECTURE.md §15).
    comments: createCommentAdapter({
      requestJira: (path, init) => api.asApp().requestJira(path, init),
      http,
    }),
  });
  const evidence = createEvidenceService({
    ...common,
    organizations,
    templates: BUILTIN_TEMPLATES,
    noticeRenderer: renderers.notice,
    recordRenderer: renderers.record,
    archive: renderers.archive,
    recordStatus: (issueId, headSeq) => recordStatusOf(recordState, issueId, headSeq),
    recordQueue,
    sha256Bytes: (bytes) => createHash('sha256').update(bytes).digest('hex'),
    newId: randomUUID,
    logger,
  });
  // F13 (ADR-44): every source read as the caller, in parallel, inside one budget.
  const awareness = createAwarenessService({
    ...common,
    organizations,
    readers: [
      createJiraSignals({ requestJira: signalsAsUser, http }),
      createAlertSignals({ requestJira: signalsAsUser, http }),
      createConfluenceSignals({ requestConfluence: confluenceSignalsAsUser, http }),
      createGraphSignals({
        requestGraph: (query, variables) => api.asUser().requestTeamworkGraph(query, variables),
      }),
    ],
    budgetMs: AWARENESS_BUDGET_MS,
    thresholdMinutes: AWARENESS_THRESHOLD_MINUTES,
    newId: randomUUID,
  });
  return {
    logger,
    jira,
    events,
    sha256,
    awareness,
    access,
    incidents,
    profiles,
    catalogue,
    classification,
    recurring,
    clocks,
    impact,
    drafts,
    evidence,
  };
}

const notExported = () =>
  Promise.reject(new Error('Files are exported from the incident panel, never here.'));

/** For surfaces that read and never export: any render is a programming error. */
export const NO_RENDERERS: Renderers = {
  notice: { pdf: notExported },
  record: { recordPdf: notExported },
  archive: {
    zip: () => {
      throw new Error('Files are exported from the incident panel, never here.');
    },
  },
};

// One set per surface's renderers: Forge may load the panel and the actions
// in one instance, and neither may end up with the other's exporters.
const built = new Map<Renderers, CoreServices>();

/**
 * The incident services, built on first use and kept for the function
 * instance's life. Only a surface that exports files passes renderers; the
 * rest leave them out and never load the PDF or ZIP code.
 */
export function createCoreServices(renderers: Renderers = NO_RENDERERS): CoreServices {
  const existing = built.get(renderers);
  if (existing) return existing;
  const services = build(renderers, createLogger());
  built.set(renderers, services);
  return services;
}
