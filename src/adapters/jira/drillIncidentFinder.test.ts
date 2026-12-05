import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { IntegrityError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createDrillIncidentFinder } from './drillIncidentFinder';
import type { JiraRequest } from './request';

function finderReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return {
    finder: createDrillIncidentFinder({ requestJira, http: instantRetries() }),
    requestJira,
  };
}

const issue = (id: string, key: string, drillId: unknown) => ({
  id,
  key,
  fields: { summary: `DRILL · ${key}` },
  properties: drillId === undefined ? {} : { 'clockwork.drill': { drillId } },
});

describe('DrillIncidentFinder', () => {
  it('finds the project’s drill incident stamped with the drill’s id', async () => {
    const { finder, requestJira } = finderReturning(
      jsonResponse(200, {
        issues: [
          issue('30001', 'INC-901', 'drill-2'),
          issue('30000', 'INC-900', 'drill-1'),
          issue('29999', 'INC-899', undefined),
        ],
      }),
    );
    await expect(finder.find('INC', 'drill-1')).resolves.toEqual({
      id: '30000',
      key: 'INC-900',
      summary: 'DRILL · INC-900',
    });
    const [path, init] = requestJira.mock.calls[0] ?? [];
    expect(path?.value).toBe(route`/rest/api/3/search/jql`.value);
    expect(JSON.parse(init?.body ?? 'null')).toEqual({
      jql: 'project = "INC" AND labels = "clockwork-drill" ORDER BY created DESC',
      fields: ['summary'],
      properties: ['clockwork.drill'],
      maxResults: 50,
    });
  });

  it('answers null when Jira has no incident for the drill', async () => {
    const { finder } = finderReturning(jsonResponse(200, { issues: [] }));
    await expect(finder.find('INC', 'drill-1')).resolves.toBeNull();
  });

  it('never puts anything but a project key into the query', async () => {
    const { finder, requestJira } = finderReturning();
    await expect(finder.find('INC" OR 1=1', 'drill-1')).rejects.toBeInstanceOf(IntegrityError);
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('treats an unreadable answer as Jira being unavailable', async () => {
    const { finder } = finderReturning(jsonResponse(200, { issues: 'none' }));
    await expect(finder.find('INC', 'drill-1')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
