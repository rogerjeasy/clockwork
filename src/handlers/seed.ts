import { createHash, randomUUID } from 'node:crypto';
import api from '@forge/api';
import { Queue } from '@forge/events';
import { publish } from '@forge/realtime';
import { createConfluenceAdapter } from '../adapters/confluence/confluenceAdapter';
import { createRecordQueue } from '../adapters/events/recordQueue';
import { createSeedQueue, seedEventSchema } from '../adapters/events/seedQueue';
import { createDemoIssuesAdapter } from '../adapters/jira/demoIssuesAdapter';
import { createJiraDirectoryAdapter } from '../adapters/jira/directoryAdapter';
import { createIncidentCreator } from '../adapters/jira/incidentCreator';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import { createOrganizationsAdapter } from '../adapters/jira/organizationsAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createBoardEvents } from '../adapters/realtime/boardEvents';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRecordStateStore } from '../adapters/sql/recordStateStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { createSqlSeedJobStore } from '../adapters/sql/seedJobStore';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE, DEMO_STORY } from '../domain/rules/builtin';
import { AppError } from '../platform/errors';
import { createLogger, errorFields } from '../platform/logger';
import type { AccessPort } from '../ports/access';
import { createRecordSpace } from '../services/evidence/recordSpace';
import { withRecordSync } from '../services/evidence/recordTrigger';
import { withJqlSync } from '../services/jql/jqlTrigger';
import { createJql } from '../composition/jql';
import { createIncidentReader } from '../services/incident/incidentReader';
import { createSeedRunner } from '../services/seed/seedRunner';
import { createSqlClient } from '../composition/sql';

// Composition root for the Northwind demo's consumer (F12, ADR-38). It has no
// user: Jira, JSM and Confluence are written as the app (ARCHITECTURE.md §15,
// "Load or remove the Northwind demo"), and only for a job a Jira admin
// started through the admin resolver, which checked Administer Jira.
const logger = createLogger();
const http = { logger };
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);

// The demo acts as Clockwork, not as a person: no roles come from a caller.
const systemAccess: AccessPort = {
  forProject: () =>
    Promise.resolve({ roles: [], source: 'none', jiraAdmin: false, canEditIssues: false }),
  forSite: () => Promise.resolve({ roles: [], jiraAdmin: false }),
  jiraAdmin: () => Promise.resolve(false),
  holders: () => Promise.resolve([]),
};

const sqlClient = createSqlClient();
const recordQueue = createRecordQueue({
  push: (event) => new Queue({ key: 'regulatory-record' }).push(event),
});
// The demo's incidents are searchable by their state in JQL as soon as they are seeded (ADR-46).
const incidents = withJqlSync(
  withRecordSync(createSqlIncidentStore({ client: sqlClient, sha256 }), recordQueue, logger),
  createJql({ client: sqlClient, logger, sha256, now: nowIso }),
);
const profiles = createSqlProfileStore({ client: sqlClient, sha256 });
const catalogue = createSqlCatalogueStore({ client: sqlClient, sha256 });
const roleMapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
const recordState = createSqlRecordStateStore({ client: sqlClient, now: nowIso });
const confluence = createConfluenceAdapter({
  requestConfluence: (path, init) => api.asApp().requestConfluence(path, init),
  http,
  boundary: () => `clockwork-${randomUUID()}`,
});
const organizations = createOrganizationsAdapter({
  requestJira: asApp,
  http,
  now: () => performance.now(),
  fieldTtlMs: 60 * 60_000,
});

const runner = createSeedRunner(
  {
    jobs: createSqlSeedJobStore({
      client: sqlClient,
      now: nowIso,
    }),
    queue: createSeedQueue({ push: (event) => new Queue({ key: 'seed' }).push(event) }),
    profiles,
    catalogue,
    roleMapping,
    directory: createJiraDirectoryAdapter({ requestJira: asApp, http }),
    serviceDesk: organizations,
    organizations,
    creator: createIncidentCreator({ requestJira: asApp, http }),
    demoIssues: createDemoIssuesAdapter({ requestJira: asApp, http }),
    reader: createIncidentReader({
      jira: createJiraRestAdapter({ requestJira: asApp, http }),
      incidents,
      profiles,
      catalogue,
      organizations,
      access: systemAccess,
      regimes: BUILTIN_REGIMES,
      now: nowIso,
      sha256,
    }),
    incidents,
    events: createBoardEvents({ publish, logger }),
    recordQueue,
    recordSpace: createRecordSpace({
      confluence,
      state: recordState,
      roleMapping: async () => (await roleMapping.current())?.doc ?? null,
      now: nowIso,
    }),
    recordState,
    confluence,
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE, story: DEMO_STORY },
    regimes: BUILTIN_REGIMES,
    now: nowIso,
    sha256,
    newId: randomUUID,
  },
  logger,
);

/** The queue consumer (async events 2.x): one step of the demo job per event. */
export async function handler(event: { readonly body?: unknown }): Promise<void> {
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  const step = seedEventSchema.safeParse(event.body);
  if (!step.success) {
    logger.error('seed.event_unreadable', { component: 'seed', outcome: 'dropped' });
    return;
  }
  try {
    const outcome = await runner.run(step.data);
    logger.info('seed.step', { component: 'seed', durationMs: durationMs(), outcome });
  } catch (error) {
    logger.error('seed.step_failed', {
      component: 'seed',
      durationMs: durationMs(),
      outcome: 'error',
      ...errorFields(error),
    });
    // An outage or a rate limit passes: the platform delivers the step again.
    if (error instanceof AppError && error.retryable) throw error;
  }
}
