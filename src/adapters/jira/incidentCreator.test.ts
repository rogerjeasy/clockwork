import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, ValidationError } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import created from './fixtures/issue-post-created.json';
import projects from './fixtures/project-search-service-desk.json';
import { createIncidentCreator, descriptionAdf } from './incidentCreator';

type Init = { method: string; body?: string } | undefined;

function creatorReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(path: Route, init?: Init) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  const creator = createIncidentCreator({ requestJira, http: instantRetries() });
  return {
    creator,
    calls: () =>
      requestJira.mock.calls.map(([path, init]) => ({
        path: path.value,
        method: init?.method ?? 'GET',
        body: init?.body ? (JSON.parse(init.body) as unknown) : null,
      })),
  };
}

const INPUT = {
  projectKey: 'INC',
  issueTypeId: '10004',
  summary: '[Demo] Card authorisation failures, EU',
  description: 'Demo data.\n\nSecond paragraph.',
  labels: ['clockwork-demo'],
};

describe('IncidentCreator.incidentProjects (F12)', () => {
  it('finds service projects with an Incident work type, either name, sorted by name', async () => {
    const { creator, calls } = creatorReturning(jsonResponse(200, projects));
    await expect(creator.incidentProjects()).resolves.toEqual([
      { key: 'INC', id: '10000', name: 'Incidents', issueTypeId: '10004' },
      { key: 'ITOPS', id: '10020', name: 'IT operations', issueTypeId: '10030' },
    ]);
    expect(calls()[0]?.path).toBe(
      '/rest/api/3/project/search?typeKey=service_desk&expand=issueTypes&startAt=0&maxResults=50',
    );
  });

  it('reads further pages until Jira says it is the last', async () => {
    const full = { ...projects, isLast: false, values: Array(50).fill(projects.values[1]) };
    const { creator, calls } = creatorReturning(
      jsonResponse(200, full),
      jsonResponse(200, projects),
    );
    expect(await creator.incidentProjects()).toHaveLength(2);
    expect(calls()[1]?.path).toContain('startAt=50');
  });

  it('passes on a refusal and refuses an answer it does not recognise', async () => {
    await expect(
      creatorReturning(jsonResponse(403, {})).creator.incidentProjects(),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      creatorReturning(jsonResponse(200, { values: 'x' })).creator.incidentProjects(),
    ).rejects.toThrow();
  });
});

describe('IncidentCreator.create (F12)', () => {
  it('creates the incident with its description as paragraphs and its labels', async () => {
    const { creator, calls } = creatorReturning(jsonResponse(201, created));
    await expect(creator.create(INPUT)).resolves.toEqual({ id: '10051', key: 'INC-51' });
    expect(calls()).toEqual([
      {
        path: '/rest/api/3/issue',
        method: 'POST',
        body: {
          fields: {
            project: { key: 'INC' },
            issuetype: { id: '10004' },
            summary: INPUT.summary,
            description: descriptionAdf(INPUT.description),
            labels: ['clockwork-demo'],
          },
        },
      },
    ]);
  });

  it('stamps issue properties in the create call itself, on both tries', async () => {
    const properties = [{ key: 'clockwork.demo', value: { seedRunId: 'r1', nonce: 'n1' } }];
    const once = creatorReturning(jsonResponse(201, created));
    await once.creator.create({ ...INPUT, properties });
    expect(once.calls()[0]?.body).toMatchObject({ properties });
    const twice = creatorReturning(
      jsonResponse(400, { errors: { labels: 'Field cannot be set.' } }),
      jsonResponse(201, created),
      jsonResponse(204, null),
    );
    await twice.creator.create({ ...INPUT, properties });
    expect(twice.calls()[1]?.body).toEqual({
      fields: { project: { key: 'INC' }, issuetype: { id: '10004' }, summary: INPUT.summary },
      properties,
    });
  });

  it('sets the description and labels after creating when the create screen lacks them', async () => {
    const { creator, calls } = creatorReturning(
      jsonResponse(400, { errors: { labels: 'Field cannot be set.' } }),
      jsonResponse(201, created),
      jsonResponse(204, null),
    );
    await expect(creator.create(INPUT)).resolves.toEqual({ id: '10051', key: 'INC-51' });
    const [, minimal, put] = calls();
    expect(minimal?.body).toEqual({
      fields: { project: { key: 'INC' }, issuetype: { id: '10004' }, summary: INPUT.summary },
    });
    expect(put).toMatchObject({
      path: '/rest/api/3/issue/10051?overrideScreenSecurity=true',
      method: 'PUT',
      body: { fields: { labels: ['clockwork-demo'] } },
    });
  });

  it('edits as the screen allows when it may not override screen security', async () => {
    const { creator, calls } = creatorReturning(
      jsonResponse(400, {}),
      jsonResponse(201, created),
      jsonResponse(403, {}),
      jsonResponse(204, null),
    );
    await creator.create(INPUT);
    expect(calls()[3]?.path).toBe('/rest/api/3/issue/10051');
  });

  it('names the fields Jira requires when it refuses even the minimal create', async () => {
    const refused = jsonResponse(400, {
      errorMessages: ['Impact is required.'],
      errors: { customfield_10050: 'Urgency is required.' },
    });
    const error = await creatorReturning(jsonResponse(400, {}), refused)
      .creator.create(INPUT)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).message).toBe('Impact is required. Urgency is required.');
    const silent = await creatorReturning(jsonResponse(400, {}), jsonResponse(400, {}))
      .creator.create(INPUT)
      .catch((e: unknown) => e);
    expect((silent as ValidationError).message).toBe('Jira gave no reason.');
  });

  it('passes on a refusal to create, and any other failure to edit', async () => {
    await expect(
      creatorReturning(jsonResponse(403, {})).creator.create(INPUT),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      creatorReturning(
        jsonResponse(400, {}),
        jsonResponse(201, created),
        jsonResponse(404, {}),
      ).creator.create(INPUT),
    ).rejects.toThrow();
  });
});

describe('descriptionAdf', () => {
  it('makes one paragraph per block of text, dropping empty ones', () => {
    expect(descriptionAdf('One.\n\n \n\nTwo.')).toEqual({
      type: 'doc',
      version: 1,
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'One.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Two.' }] },
      ],
    });
  });
});
