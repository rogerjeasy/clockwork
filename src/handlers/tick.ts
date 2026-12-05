import { createHash } from 'node:crypto';
import api from '@forge/api';
import { Queue } from '@forge/events';
import sql from '@forge/sql';
import { createDrillQueue } from '../adapters/events/drillQueue';
import { createRecordQueue } from '../adapters/events/recordQueue';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlDrillStore } from '../adapters/sql/drillStore';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createLogger, errorFields } from '../platform/logger';
import { createDrillWatchdog } from '../services/drill/drillWatchdog';
import { createTickService } from '../services/escalation/tick';
import { withRecordSync } from '../services/evidence/recordTrigger';

// Composition root for the five-minute tick. It has no user, so Jira is read
// and written as the app (ARCHITECTURE.md §15: scheduled tick, internal comments).
const logger = createLogger();
const http = { logger };
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);

const sqlClient = createForgeSqlClient(sql);
const recordQueue = createRecordQueue({
  push: (event) => new Queue({ key: 'regulatory-record' }).push(event),
});
const tick = createTickService({
  search: createIncidentSearchAdapter({ requestJira: asApp, http }),
  // Escalations are evidence too: the Confluence record follows them (F7 C4).
  incidents: withRecordSync(
    createSqlIncidentStore({ client: sqlClient, sha256 }),
    recordQueue,
    logger,
  ),
  profiles: createSqlProfileStore({ client: sqlClient, sha256 }),
  comments: createCommentAdapter({ requestJira: asApp, http }),
  regimes: BUILTIN_REGIMES,
  now: nowIso,
  sha256,
});

// Drill Mode (ADR-39): a running drill whose beat chain broke is restarted here.
const watchdog = createDrillWatchdog({
  drills: createSqlDrillStore({ client: sqlClient }),
  queue: createDrillQueue({ push: (event) => new Queue({ key: 'drill' }).push(event) }),
  now: nowIso,
});

async function restartDrills(): Promise<void> {
  try {
    const restarted = await watchdog.restartStale();
    if (restarted > 0)
      logger.warn('tick.drills_restarted', { component: 'tick', incidents: restarted });
  } catch (error) {
    logger.error('tick.drills_failed', {
      component: 'tick',
      outcome: 'error',
      ...errorFields(error),
    });
  }
}

export async function run(): Promise<void> {
  await restartDrills();
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  try {
    const report = await tick.run();
    for (const failure of report.failures) {
      logger.error('tick.incident_failed', {
        component: 'tick',
        issueKey: failure.issueKey,
        outcome: 'error',
        ...errorFields(failure.error),
      });
    }
    if (report.truncated) {
      // More incidents than one run takes: the oldest wait for a later run.
      logger.warn('tick.truncated', { component: 'tick', incidents: report.incidents });
    }
    logger.info('tick.completed', {
      component: 'tick',
      durationMs: durationMs(),
      outcome: !report.profile ? 'no_profile' : report.failures.length > 0 ? 'partial' : 'ok',
      incidents: report.incidents,
      escalated: report.escalated,
    });
  } catch (error) {
    // Scheduled triggers are not retried; the next run, five minutes on, catches up.
    logger.error('tick.failed', {
      component: 'tick',
      durationMs: durationMs(),
      outcome: 'error',
      ...errorFields(error),
    });
  }
}
