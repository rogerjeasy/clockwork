import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { IntegrityError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import issueCreated from './fixtures/issue-created.json';
import issueLabels from './fixtures/issue-labels.json';
import statusDone from './fixtures/status-done.json';
import type { JiraRequest } from './request';
import { createWorkflowAdapter } from './workflowAdapter';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return { jira: createWorkflowAdapter({ requestJira, http: instantRetries() }), requestJira };
}

describe('WorkflowAdapter (F11 workflow guard)', () => {
  it('reads the category of the status a transition goes to', async () => {
    const { jira, requestJira } = adapterReturning(jsonResponse(200, statusDone));
    await expect(jira.statusCategory('10003')).resolves.toBe('done');
    expect(requestJira.mock.calls[0]?.[0].value).toBe(route`/rest/api/3/status/10003`.value);
  });

  it('reads the issue’s creation time in UTC and its labels', async () => {
    const { jira, requestJira } = adapterReturning(jsonResponse(200, issueLabels));
    await expect(jira.issue('10042')).resolves.toEqual({
      id: '10042',
      key: 'INC-7',
      createdAt: '2026-11-14T04:44:00.000Z',
      labels: ['clockwork-drill', 'payments'],
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/issue/10042?fields=created,labels`.value,
    );
  });

  it('reads an issue with no labels field as having none', async () => {
    const { jira } = adapterReturning(jsonResponse(200, issueCreated));
    await expect(jira.issue('10042')).resolves.toMatchObject({ labels: [] });
  });

  it('rejects answers that do not match what Jira documents', async () => {
    const { jira } = adapterReturning(
      jsonResponse(200, { name: 'Resolved' }),
      jsonResponse(200, { ...issueLabels, fields: { created: 'yesterday' } }),
    );
    await expect(jira.statusCategory('10003')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(jira.issue('10042')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('never puts anything but a numeric id into a path', async () => {
    const { jira, requestJira } = adapterReturning();
    await expect(jira.statusCategory('../myself')).rejects.toBeInstanceOf(IntegrityError);
    await expect(jira.issue('INC-7')).rejects.toBeInstanceOf(IntegrityError);
    expect(requestJira).not.toHaveBeenCalled();
  });
});
