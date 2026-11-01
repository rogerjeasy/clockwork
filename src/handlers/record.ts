import { createHash, randomUUID } from 'node:crypto';
import api from '@forge/api';
import sql from '@forge/sql';
import { createConfluenceAdapter } from '../adapters/confluence/confluenceAdapter';
import { recordJobSchema } from '../adapters/events/recordQueue';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import { createOrganizationsAdapter } from '../adapters/jira/organizationsAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createEvidencePdf } from '../adapters/pdf/evidencePdf';
import { createNoticePdf } from '../adapters/pdf/noticePdf';
import { createSqlCatalogueStore } from '../adapters/sql/catalogueStore';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { createSqlRecordStateStore } from '../adapters/sql/recordStateStore';
import { createSqlRoleMappingStore } from '../adapters/sql/roleMappingStore';
import { createZipArchive } from '../adapters/zip/zipArchive';
import { BUILTIN_REGIMES, BUILTIN_TEMPLATES } from '../domain/rules/builtin';
import { AppError } from '../platform/errors';
import { createLogger, errorFields } from '../platform/logger';
import type { AccessPort } from '../ports/access';
import { createRecordService } from '../services/evidence/recordService';

// Composition root for the Confluence record consumer (F7.3). It has no user:
// Jira and Confluence are read and written as the app (ARCHITECTURE.md §15,
// "Create/update Regulatory Record page and space").
const logger = createLogger();
const http = { logger };
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);
const PRODUCER = 'Clockwork for Jira Service Management';

// The record is written for the evidence roles, not for a caller: nothing here
// is decided by who asked, so the snapshot carries no roles.
const systemAccess: AccessPort = {
  forProject: () =>
    Promise.resolve({ roles: [], source: 'none', jiraAdmin: false, canEditIssues: false }),
  forSite: () => Promise.resolve({ roles: [], jiraAdmin: false }),
  jiraAdmin: () => Promise.resolve(false),
  holders: () => Promise.resolve([]),
};

const sqlClient = createForgeSqlClient(sql);
const roleMapping = createSqlRoleMappingStore({ client: sqlClient, sha256 });
const record = createRecordService({
  jira: createJiraRestAdapter({ requestJira: asApp, http }),
  incidents: createSqlIncidentStore({ client: sqlClient, sha256 }),
  profiles: createSqlProfileStore({ client: sqlClient, sha256 }),
  catalogue: createSqlCatalogueStore({ client: sqlClient, sha256 }),
  organizations: createOrganizationsAdapter({
    requestJira: asApp,
    http,
    now: () => performance.now(),
    fieldTtlMs: 60 * 60_000,
  }),
  access: systemAccess,
  regimes: BUILTIN_REGIMES,
  templates: BUILTIN_TEMPLATES,
  noticeRenderer: createNoticePdf({ producer: PRODUCER }),
  recordRenderer: createEvidencePdf({ producer: PRODUCER }),
  archive: createZipArchive(),
  sha256Bytes: (bytes) => createHash('sha256').update(bytes).digest('hex'),
  confluence: createConfluenceAdapter({
    requestConfluence: (path, init) => api.asApp().requestConfluence(path, init),
    http,
    boundary: () => `clockwork-${randomUUID()}`,
  }),
  state: createSqlRecordStateStore({ client: sqlClient, now: nowIso }),
  comments: createCommentAdapter({ requestJira: asApp, http }),
  roleMapping: async () => (await roleMapping.current())?.doc ?? null,
  now: nowIso,
  sha256,
});

/** The queue consumer (async events 2.x): one job per event, its body as pushed. */
export async function handler(event: { readonly body?: unknown }): Promise<void> {
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  const job = recordJobSchema.safeParse(event.body);
  if (!job.success) {
    logger.error('record.job_unreadable', { component: 'record', outcome: 'dropped' });
    return;
  }
  try {
    const outcome =
      job.data.kind === 'incident'
        ? await record.syncIncident(job.data.issueId, { force: job.data.force === true })
        : (await record.syncReaders(), 'readers');
    logger.info('record.synced', { component: 'record', durationMs: durationMs(), outcome });
  } catch (error) {
    logger.error('record.failed', {
      component: 'record',
      durationMs: durationMs(),
      outcome: 'error',
      ...errorFields(error),
    });
    // An outage or a rate limit passes: the platform delivers the job again.
    // Anything else would fail the same way again, so the next change retries it.
    if (error instanceof AppError && error.retryable) throw error;
  }
}
