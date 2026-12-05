import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import created from './fixtures/issue-create-response.json';
import projects from './fixtures/project-search-create.json';
import { createIncidentCreator } from './incidentCreator';
import type { JiraRequest } from './request';

function creatorReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return { creator: createIncidentCreator({ requestJira, http: instantRetries() }), requestJira };
}

describe('IncidentCreator.incidentProjects', () => {
  it('lists the projects the caller may create in that have an incident issue type', async () => {
    const { creator, requestJira } = creatorReturning(jsonResponse(200, projects));
    await expect(creator.incidentProjects()).resolves.toEqual([
      { key: 'INC', id: '10000', name: 'Incidents', issueTypeId: '10004' },
    ]);
    const [path] = requestJira.mock.calls[0] ?? [];
    expect(path?.value).toContain('/rest/api/3/project/search?action=create&expand=issueTypes');
  });

  it('follows pages until the last', async () => {
    const full = {
      isLast: false,
      values: Array.from({ length: 50 }, (_, i) => ({
        id: String(20_000 + i),
        key: `P${String(i)}`,
        name: `Project ${String(i)}`,
        issueTypes: [{ id: '1', name: 'Incident' }],
      })),
    };
    const { creator, requestJira } = creatorReturning(
      jsonResponse(200, full),
      jsonResponse(200, projects),
    );
    await expect(creator.incidentProjects()).resolves.toHaveLength(51);
    expect(requestJira).toHaveBeenCalledTimes(2);
  });

  it('treats an unreadable answer as Jira being unavailable', async () => {
    const { creator } = creatorReturning(jsonResponse(200, { values: 'nope' }));
    await expect(creator.incidentProjects()).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});

describe('IncidentCreator.create', () => {
  it('creates the issue with its description as paragraphs and its labels', async () => {
    const { creator, requestJira } = creatorReturning(jsonResponse(201, created));
    await expect(
      creator.create({
        projectKey: 'INC',
        issueTypeId: '10004',
        summary: 'DRILL · Card authorisation failures, EU',
        description: 'First paragraph.\n\nSecond paragraph.\n\n',
        labels: ['clockwork-drill'],
      }),
    ).resolves.toEqual({ key: 'INC-900', id: '10100' });
    const [path, init] = requestJira.mock.calls[0] ?? [];
    expect(path?.value).toBe(route`/rest/api/3/issue`.value);
    expect(JSON.parse(init?.body ?? 'null')).toEqual({
      fields: {
        project: { key: 'INC' },
        issuetype: { id: '10004' },
        summary: 'DRILL · Card authorisation failures, EU',
        description: {
          type: 'doc',
          version: 1,
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'First paragraph.' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Second paragraph.' }] },
          ],
        },
        labels: ['clockwork-drill'],
      },
    });
  });

  it('stamps issue properties on the issue as it is created, in the same request', async () => {
    const { creator, requestJira } = creatorReturning(jsonResponse(201, created));
    await creator.create({
      projectKey: 'INC',
      issueTypeId: '10004',
      summary: 'DRILL · Card authorisation failures, EU',
      description: '',
      labels: ['clockwork-drill'],
      properties: [{ key: 'clockwork.drill', value: { drillId: 'drill-1' } }],
    });
    const [, init] = requestJira.mock.calls[0] ?? [];
    expect(JSON.parse(init?.body ?? 'null')).toMatchObject({
      properties: [{ key: 'clockwork.drill', value: { drillId: 'drill-1' } }],
    });
  });

  it('never retries a failed create, which may have landed', async () => {
    const { creator, requestJira } = creatorReturning(jsonResponse(503, {}));
    await expect(
      creator.create({
        projectKey: 'INC',
        issueTypeId: '1',
        summary: 's',
        description: '',
        labels: [],
      }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('says when the caller may not create there, and when Jira’s answer is unreadable', async () => {
    const input = {
      projectKey: 'INC',
      issueTypeId: '1',
      summary: 's',
      description: '',
      labels: [],
    };
    await expect(
      creatorReturning(jsonResponse(403, {})).creator.create(input),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      creatorReturning(jsonResponse(201, { key: 'INC-1' })).creator.create(input),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
