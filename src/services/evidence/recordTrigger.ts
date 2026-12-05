import { errorFields, type Logger } from '../../platform/logger';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { RecordQueuePort } from '../../ports/recordQueue';

/**
 * The incident store, scheduling the Confluence record after every change that
 * lands (F7 C4), so no service needs to know the record exists. A queue that
 * refuses is logged and never fails the action: the evidence is already stored.
 */
export function withRecordSync(
  store: IncidentStorePort,
  queue: RecordQueuePort,
  logger: Logger,
): IncidentStorePort {
  return {
    load: (issueId) => store.load(issueId),
    loadMany: (issueIds) => store.loadMany(issueIds),
    loadReports: (issueIds) => store.loadReports(issueIds),
    chain: (issueId) => store.chain(issueId),
    findApplied: (key) => store.findApplied(key),
    activeSince: (since, limit) => store.activeSince(since, limit),
    async append(request) {
      const outcome = await store.append(request);
      if (outcome === 'appended') {
        await queue.incidentChanged(request.issueId).catch((error: unknown) => {
          logger.warn('record.schedule_failed', {
            component: 'record',
            issueKey: request.issueKey,
            outcome: 'unscheduled',
            ...errorFields(error),
          });
        });
      }
      return outcome;
    },
  };
}
