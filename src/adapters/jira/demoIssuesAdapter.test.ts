import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, ValidationError } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createDemoIssuesAdapter, createServiceProjectAdapter } from './demoIssuesAdapter';
import myself from './fixtures/myself-app.json';
import projectCreated from './fixtures/project-created.json';
import labelled from './fixtures/search-labelled.json';
import transitions from './fixtures/issue-transitions.json';

type Init = { method: string; body: string } | undefined;

function returning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(path: Route, init?: Init) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  const deps = { requestJira, http: instantRetries() };
  return {
    issues: createDemoIssuesAdapter(deps),
    projects: createServiceProjectAdapter(deps),
    calls: () =>
      requestJira.mock.calls.map(([path, init]) => ({
        path: path.value,
        method: init?.method ?? 'GET',
        body: init?.body ? (JSON.parse(init.body) as unknown) : null,
      })),
  };
}

const status = (key: string) =>
  jsonResponse(200, { fields: { status: { statusCategory: { key } } } });
const ok = jsonResponse(204, null);

describe('DemoIssues.findLabelled (F12)', () => {
  it('finds the project’s issues with the label, newest first', async () => {
    const { issues, calls } = returning(jsonResponse(200, labelled));
    await expect(issues.findLabelled('INC', 'clockwork-demo')).resolves.toEqual([
      { id: '10051', key: 'INC-51', summary: '[Demo] Card authorisation failures, EU' },
    ]);
    expect(calls()[0]).toMatchObject({
      path: '/rest/api/3/search/jql',
      method: 'POST',
      body: {
        jql: 'project = "INC" AND labels = "clockwork-demo" ORDER BY created DESC',
        fields: ['summary'],
      },
    });
  });
});

describe('DemoIssues.resolve (F12)', () => {
  it('takes the transition to a done status', async () => {
    const { issues, calls } = returning(
      status('new'),
      jsonResponse(200, transitions),
      ok,
      status('done'),
    );
    await expect(issues.resolve('10051')).resolves.toBe(true);
    expect(calls()[2]).toMatchObject({
      path: '/rest/api/3/issue/10051/transitions',
      body: { transition: { id: '761' } },
    });
  });

  it('gives a resolution when the screen asks for one, and walks through an in-progress status', async () => {
    const onlyProgress = { transitions: [transitions.transitions[0]] };
    const { issues, calls } = returning(
      status('new'),
      jsonResponse(200, onlyProgress),
      ok,
      status('indeterminate'),
      jsonResponse(200, transitions),
      jsonResponse(400, {}),
      ok,
      status('done'),
    );
    await expect(issues.resolve('10051')).resolves.toBe(true);
    expect(calls()[6]?.body).toEqual({
      transition: { id: '761' },
      fields: { resolution: { name: 'Done' } },
    });
  });

  it('answers true at once for a resolved issue, false when no way leads to done', async () => {
    expect(await returning(status('done')).issues.resolve('1')).toBe(true);
    expect(
      await returning(status('new'), jsonResponse(200, { transitions: [] })).issues.resolve('1'),
    ).toBe(false);
    expect(
      await returning(
        status('new'),
        jsonResponse(200, transitions),
        jsonResponse(400, {}),
        jsonResponse(400, {}),
      ).issues.resolve('1'),
    ).toBe(false);
  });

  it('stops after a few steps on a workflow that never reaches done', async () => {
    const loop = { transitions: [transitions.transitions[0]] };
    const responses = Array.from({ length: 4 }, () => [
      status('indeterminate'),
      jsonResponse(200, loop),
      ok,
    ]).flat();
    expect(await returning(...responses, status('indeterminate')).issues.resolve('1')).toBe(false);
  });

  it('passes on a refused transition', async () => {
    await expect(
      returning(
        status('new'),
        jsonResponse(200, transitions),
        jsonResponse(403, {}),
      ).issues.resolve('1'),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      returning(
        status('new'),
        jsonResponse(200, transitions),
        jsonResponse(400, {}),
        jsonResponse(403, {}),
      ).issues.resolve('1'),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('DemoIssues.remove (F12)', () => {
  const labels = (list: string[]) => jsonResponse(200, { fields: { labels: list } });

  it('deletes an issue that still carries the label', async () => {
    const { issues, calls } = returning(labels(['clockwork-demo']), ok);
    await expect(issues.remove('10051', 'clockwork-demo')).resolves.toBe('deleted');
    expect(calls()[1]).toMatchObject({
      path: '/rest/api/3/issue/10051?deleteSubtasks=true',
      method: 'DELETE',
    });
  });

  it('keeps an issue whose label someone took off', async () => {
    expect(await returning(labels([])).issues.remove('1', 'clockwork-demo')).toBe('unlabelled');
    expect(
      await returning(jsonResponse(200, { fields: {} })).issues.remove('1', 'clockwork-demo'),
    ).toBe('unlabelled');
  });

  it('says when it is gone or Jira refuses', async () => {
    expect(await returning(jsonResponse(404, {})).issues.remove('1', 'x')).toBe('gone');
    expect(await returning(jsonResponse(403, {})).issues.remove('1', 'x')).toBe('not_permitted');
    expect(await returning(labels(['x']), jsonResponse(404, {})).issues.remove('1', 'x')).toBe(
      'gone',
    );
    expect(await returning(labels(['x']), jsonResponse(403, {})).issues.remove('1', 'x')).toBe(
      'not_permitted',
    );
    await expect(
      returning(
        labels(['x']),
        jsonResponse(500, {}),
        jsonResponse(500, {}),
        jsonResponse(500, {}),
      ).issues.remove('1', 'x'),
    ).rejects.toThrow();
  });
});

describe('DemoIssues.appAccountId (F12)', () => {
  it('reads the app’s own account once', async () => {
    const { issues, calls } = returning(jsonResponse(200, myself));
    expect(await issues.appAccountId()).toBe('712020:4a1c-app-clockwork');
    expect(await issues.appAccountId()).toBe('712020:4a1c-app-clockwork');
    expect(calls()).toHaveLength(1);
  });
});

describe('ServiceProject.createItsmProject (F12)', () => {
  const input = { key: 'INC', name: 'Incidents', leadAccountId: 'acc-admin' };

  it('creates a service project from the IT service management template, led by the caller', async () => {
    const { projects, calls } = returning(jsonResponse(201, projectCreated));
    await expect(projects.createItsmProject(input)).resolves.toEqual({ id: '10040', key: 'INC' });
    expect(calls()[0]).toEqual({
      path: '/rest/api/3/project',
      method: 'POST',
      body: {
        key: 'INC',
        name: 'Incidents',
        projectTypeKey: 'service_desk',
        projectTemplateKey: 'com.atlassian.servicedesk:simplified-it-service-management',
        leadAccountId: 'acc-admin',
        assigneeType: 'UNASSIGNED',
      },
    });
  });

  it('says in its own words when the key or the name is taken', async () => {
    const taken = (errors: Record<string, string>) =>
      returning(jsonResponse(400, { errorMessages: [], errors })).projects.createItsmProject(input);
    await expect(taken({ projectKey: 'x' })).rejects.toThrow('already uses the key INC');
    await expect(taken({ projectName: 'x' })).rejects.toThrow('already has this name');
    await expect(taken({})).rejects.toBeInstanceOf(ValidationError);
    await expect(
      returning(jsonResponse(400, {})).projects.createItsmProject(input),
    ).rejects.toThrow('did not create the project');
    await expect(
      returning(jsonResponse(403, {})).projects.createItsmProject(input),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});
