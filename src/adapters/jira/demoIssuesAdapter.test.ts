import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, ValidationError } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createDemoIssuesAdapter, createServiceProjectAdapter } from './demoIssuesAdapter';
import changelog from './fixtures/issue-changelog.json';
import demoState from './fixtures/issue-demo-state.json';
import property from './fixtures/issue-property-demo.json';
import myself from './fixtures/myself-app.json';
import projectCreated from './fixtures/project-created.json';
import templateMissing from './fixtures/project-template-missing.json';
import labelled from './fixtures/search-created-by-app.json';
import transitions from './fixtures/issue-transitions.json';

type Init = { method: string; body?: string } | undefined;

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
    inits: () => requestJira.mock.calls.map(([, init]) => init),
  };
}

const status = (key: string) =>
  jsonResponse(200, { fields: { status: { statusCategory: { key } } } });
const ok = jsonResponse(204, null);

describe('DemoIssues.findStamped (F12, ADR-38)', () => {
  it('reads the stamps of the issues the app created in the project, newest first', async () => {
    const other = { key: 'clockwork.demo', value: { ...property.value, nonce: 'other' } };
    const { issues, calls } = returning(
      jsonResponse(200, myself),
      jsonResponse(200, labelled),
      jsonResponse(200, property),
      jsonResponse(200, other),
    );
    await expect(issues.findStamped('INC', property.value.nonce)).resolves.toEqual([
      { id: '10051', key: 'INC-51' },
    ]);
    expect(calls()[1]).toMatchObject({
      path: '/rest/api/3/search/jql',
      method: 'POST',
      body: {
        jql: 'project = "INC" AND creator = "712020:4a1c-app-clockwork" ORDER BY created DESC',
        maxResults: 50,
      },
    });
    expect(
      calls()
        .slice(2)
        .map((c) => c.path),
    ).toEqual([
      '/rest/api/3/issue/10051/properties/clockwork.demo',
      '/rest/api/3/issue/10052/properties/clockwork.demo',
    ]);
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

describe('DemoIssues.stampOf (F12, ADR-38)', () => {
  it('reads the stamp the seed set when it created the issue', async () => {
    const { issues, calls } = returning(jsonResponse(200, property));
    expect(await issues.stampOf('10051')).toEqual(property.value);
    expect(calls()[0]).toMatchObject({
      path: '/rest/api/3/issue/10051/properties/clockwork.demo',
      method: 'GET',
    });
  });

  it('finds no stamp on an issue without the property, or with one someone else shaped', async () => {
    expect(await returning(jsonResponse(404, {})).issues.stampOf('1')).toBeNull();
    const shaped = jsonResponse(200, { key: 'clockwork.demo', value: { nonce: 'n' } });
    expect(await returning(shaped).issues.stampOf('1')).toBeNull();
    await expect(returning(jsonResponse(403, {})).issues.stampOf('1')).rejects.toBeInstanceOf(
      PermissionError,
    );
  });
});

describe('DemoIssues.inspect (F12, ADR-38)', () => {
  const state = (fields: Record<string, unknown>) =>
    jsonResponse(200, { id: '1', key: 'INC-1', fields });

  it('reads the labels, the proof, the sub-tasks and whether only apps touched it', async () => {
    const { issues, calls } = returning(
      jsonResponse(200, demoState),
      jsonResponse(200, property),
      jsonResponse(200, changelog),
    );
    expect(await issues.inspect('10051')).toEqual({
      labels: ['clockwork-demo'],
      stamp: property.value,
      subtasks: 0,
      changedByPeople: false,
    });
    expect(calls().map((c) => c.path)).toEqual([
      '/rest/api/3/issue/10051?fields=labels,subtasks,comment',
      '/rest/api/3/issue/10051/properties/clockwork.demo',
      '/rest/api/3/issue/10051/changelog?maxResults=100',
    ]);
  });

  it('counts a person’s edit or comment, a history too long to read, and sub-tasks', async () => {
    const person = { accountId: 'acc-1', accountType: 'atlassian' };
    const edited = { ...changelog, values: [...changelog.values, { id: '9', author: person }] };
    const read = async (...responses: ResponseLike[]) =>
      returning(...responses).issues.inspect('1');
    expect(
      await read(jsonResponse(200, demoState), jsonResponse(404, {}), jsonResponse(200, edited)),
    ).toMatchObject({ stamp: null, changedByPeople: true });
    const commented = state({ comment: { comments: [{ author: person }], total: 1 } });
    expect(
      await read(commented, jsonResponse(404, {}), jsonResponse(200, changelog)),
    ).toMatchObject({ labels: [], changedByPeople: true });
    const longer = { ...changelog, isLast: false };
    expect(await read(state({}), jsonResponse(404, {}), jsonResponse(200, longer))).toMatchObject({
      changedByPeople: true,
    });
    const hidden = state({ comment: { comments: [], total: 3 } });
    expect(await read(hidden, jsonResponse(404, {}), jsonResponse(200, changelog))).toMatchObject({
      changedByPeople: true,
    });
    const anonymous = { ...changelog, values: [{ id: '9' }] };
    expect(
      await read(state({}), jsonResponse(404, {}), jsonResponse(200, anonymous)),
    ).toMatchObject({ changedByPeople: true });
    const parent = state({ subtasks: [{ id: '2' }, { id: '3' }] });
    expect(await read(parent, jsonResponse(404, {}), jsonResponse(200, changelog))).toMatchObject({
      subtasks: 2,
      changedByPeople: false,
    });
  });

  it('says when the issue is gone or the app may not read it', async () => {
    expect(await returning(jsonResponse(404, {})).issues.inspect('1')).toBe('gone');
    expect(await returning(jsonResponse(403, {})).issues.inspect('1')).toBe('not_permitted');
    expect(await returning(jsonResponse(401, {})).issues.inspect('1')).toBe('not_permitted');
  });
});

describe('DemoIssues.delete (F12, ADR-38)', () => {
  it('deletes the issue and never its sub-tasks', async () => {
    const { issues, calls, inits } = returning(ok);
    await expect(issues.delete('10051')).resolves.toBe('deleted');
    expect(calls()[0]).toMatchObject({ path: '/rest/api/3/issue/10051', method: 'DELETE' });
    // No body, not even an empty one: Atlassian's APIs may answer 415 to one.
    expect(inits()[0]).toEqual({ method: 'DELETE', headers: { Accept: 'application/json' } });
  });

  it('says when it is gone, refused for its sub-tasks, or not permitted', async () => {
    expect(await returning(jsonResponse(404, {})).issues.delete('1')).toBe('gone');
    expect(await returning(jsonResponse(400, {})).issues.delete('1')).toBe('refused');
    expect(await returning(jsonResponse(403, {})).issues.delete('1')).toBe('not_permitted');
    expect(await returning(jsonResponse(401, {})).issues.delete('1')).toBe('not_permitted');
    await expect(
      returning(jsonResponse(500, {}), jsonResponse(500, {}), jsonResponse(500, {})).issues.delete(
        '1',
      ),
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

  const templates = (calls: { body: unknown }[]) =>
    calls.map((call) => (call.body as { projectTemplateKey: string }).projectTemplateKey);

  it('creates a service project from the IT service management template, led by the caller', async () => {
    const { projects, calls } = returning(jsonResponse(201, projectCreated));
    await expect(projects.createItsmProject(input)).resolves.toEqual({ id: '10040', key: 'INC' });
    expect(calls()).toEqual([
      {
        path: '/rest/api/3/project',
        method: 'POST',
        body: {
          key: 'INC',
          name: 'Incidents',
          projectTypeKey: 'service_desk',
          projectTemplateKey:
            'com.atlassian.servicedesk:simplified-it-service-management-operations',
          leadAccountId: 'acc-admin',
          assigneeType: 'UNASSIGNED',
        },
      },
    ]);
  });

  it('tries the next IT service management template only when Jira says the template does not exist', async () => {
    const { projects, calls } = returning(
      jsonResponse(400, templateMissing),
      jsonResponse(201, projectCreated),
    );
    await expect(projects.createItsmProject(input)).resolves.toEqual({ id: '10040', key: 'INC' });
    expect(templates(calls())).toEqual([
      'com.atlassian.servicedesk:simplified-it-service-management-operations',
      'com.atlassian.servicedesk:simplified-it-service-management',
    ]);
  });

  it('says it could not create the project once no template exists on the site', async () => {
    const { projects, calls } = returning(
      jsonResponse(400, templateMissing),
      jsonResponse(400, templateMissing),
      jsonResponse(400, templateMissing),
    );
    await expect(projects.createItsmProject(input)).rejects.toThrow(
      'Jira did not create the project',
    );
    expect(templates(calls())).toEqual([
      'com.atlassian.servicedesk:simplified-it-service-management-operations',
      'com.atlassian.servicedesk:simplified-it-service-management',
      'com.atlassian.servicedesk:simplified-it-service-management-basic',
    ]);
  });

  it('never tries another template after a key or name error, or any other failure', async () => {
    const keyTaken = returning(
      jsonResponse(400, { ...templateMissing, errors: { projectKey: 'taken' } }),
    );
    await expect(keyTaken.projects.createItsmProject(input)).rejects.toThrow(
      'already uses the key',
    );
    expect(keyTaken.calls()).toHaveLength(1);
    const other = returning(jsonResponse(400, { errorMessages: ['Something else.'], errors: {} }));
    await expect(other.projects.createItsmProject(input)).rejects.toBeInstanceOf(ValidationError);
    expect(other.calls()).toHaveLength(1);
    const down = returning(jsonResponse(503, null));
    await expect(down.projects.createItsmProject(input)).rejects.toBeInstanceOf(Error);
    expect(down.calls()).toHaveLength(1);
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
