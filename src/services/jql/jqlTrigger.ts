import type { IncidentStorePort } from '../../ports/incidentStore';
import type { JqlSync } from './jqlSync';

/**
 * The incident store, bringing the incident's JQL state up to date after every
 * change that lands (ADR-46), so no service needs to know the property exists.
 * `incidentChanged` never fails, so neither does the action.
 */
export function withJqlSync(
  store: IncidentStorePort,
  jql: Pick<JqlSync, 'incidentChanged'>,
): IncidentStorePort {
  return {
    ...store,
    async append(request) {
      const outcome = await store.append(request);
      if (outcome === 'appended') await jql.incidentChanged(request.issueId, request.issueKey);
      return outcome;
    },
  };
}
