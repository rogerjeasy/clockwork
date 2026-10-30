import type { IncidentSummary } from '@clockwork/shared';
import type { JiraPort } from '../../ports/jira';

export interface IncidentService {
  /** The panel header for one incident, read with the caller's Jira permissions. */
  getSummary(issueKey: string): Promise<IncidentSummary>;
}

export function createIncidentService(deps: { jira: JiraPort }): IncidentService {
  return {
    async getSummary(issueKey) {
      const issue = await deps.jira.getIssue(issueKey);
      // Until the awareness custom field ships, Created is the awareness anchor and is labelled as such.
      return { issueKey: issue.key, awareness: { at: issue.createdAt, source: 'created' } };
    },
  };
}
