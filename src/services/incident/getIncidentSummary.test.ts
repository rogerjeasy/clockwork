import { describe, expect, it } from 'vitest';
import type { JiraPort } from '../../ports/jira';
import { createIncidentService } from './getIncidentSummary';

const jira: JiraPort = {
  getIssue: (key) => Promise.resolve({ key, createdAt: '2026-11-14T04:44:00.000Z' }),
};

describe('incident service', () => {
  it('uses the Created time as the awareness anchor until the awareness field exists', async () => {
    await expect(createIncidentService({ jira }).getSummary('INC-7')).resolves.toEqual({
      issueKey: 'INC-7',
      awareness: { at: '2026-11-14T04:44:00.000Z', source: 'created' },
    });
  });
});
