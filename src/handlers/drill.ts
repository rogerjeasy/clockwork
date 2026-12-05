import { createHash } from 'node:crypto';
import api from '@forge/api';
import { Queue } from '@forge/events';
import sql from '@forge/sql';
import { createDrillQueue, drillJobSchema } from '../adapters/events/drillQueue';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlDrillStore } from '../adapters/sql/drillStore';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { AppError } from '../platform/errors';
import { createLogger, errorFields } from '../platform/logger';
import { createDrillBeat } from '../services/drill/drillBeat';
import { createEscalator } from '../services/escalation/escalator';

// Composition root for the drill queue's consumer (F10, ADR-39). It has no
// user: the drill's incident is read and commented on as the app, as the tick
// does for real incidents (ARCHITECTURE.md §15). A drill's evidence never
// queues a Confluence sync: drills keep no Regulatory Record.
const logger = createLogger();
const http = { logger };
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);

const sqlClient = createForgeSqlClient(sql);
const incidents = createSqlIncidentStore({ client: sqlClient, sha256 });
const beat = createDrillBeat({
  incidents,
  drills: createSqlDrillStore({ client: sqlClient }),
  profiles: createSqlProfileStore({ client: sqlClient, sha256 }),
  search: createIncidentSearchAdapter({ requestJira: asApp, http }),
  escalator: createEscalator({
    incidents,
    comments: createCommentAdapter({ requestJira: asApp, http }),
    regimes: BUILTIN_REGIMES,
    sha256,
  }),
  queue: createDrillQueue({ push: (event) => new Queue({ key: 'drill' }).push(event) }),
  regimes: BUILTIN_REGIMES,
  sha256,
  now: nowIso,
});

/** The queue consumer (async events 2.x): one beat per event, its body as pushed. */
export async function handler(event: { readonly body?: unknown }): Promise<void> {
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  const job = drillJobSchema.safeParse(event.body);
  if (!job.success) {
    logger.error('drill.job_unreadable', { component: 'drill', outcome: 'dropped' });
    return;
  }
  try {
    const outcome = await beat.beat(job.data);
    logger.info('drill.beat', { component: 'drill', durationMs: durationMs(), outcome });
  } catch (error) {
    logger.error('drill.beat_failed', {
      component: 'drill',
      durationMs: durationMs(),
      outcome: 'error',
      ...errorFields(error),
    });
    // The next beat is already scheduled and retries this one's work. An outage
    // before the claim is redelivered; after it, a redelivery finds the beat taken.
    if (error instanceof AppError && error.retryable) throw error;
  }
}
