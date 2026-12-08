import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import issueTypes from './fixtures/issuetypes.json';
import page1 from './fixtures/search-incidents-page1.json';
import page2 from './fixtures/search-incidents-page2.json';
import labelled from './fixtures/search-incidents-labels.json';
import project from './fixtures/project.json';
import projectSearch from './fixtures/project-search.json';
import { createIncidentSearchAdapter } from './incidentSearchAdapter';
import type { JiraRequest } from './request';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return {
    search: createIncidentSearchAdapter({ requestJira, http: instantRetries() }),
    requestJira,
  };
}

const bodyOf = (call: Parameters<JiraRequest> | undefined): unknown =>
  JSON.parse(call?.[1]?.body ?? 'null');

describe('IncidentSearchAdapter.recentIncidents', () => {
  it('searches every incident issue type, newest first, and reads times in UTC', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, page1),
      jsonResponse(200, page2),
    );
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 500)).resolves.toEqual([
      {
        id: '10043',
        key: 'INC-8',
        summary: 'Card payments failing at checkout',
        projectKey: 'INC',
        projectName: 'Incidents',
        createdAt: '2026-11-15T08:00:00.000Z',
        assignee: 'acc-priya',
        labels: ['clockwork-drill'],
      },
      {
        id: '10042',
        key: 'INC-7',
        summary: 'Login latency in the EU region',
        projectKey: 'INC',
        projectName: 'Incidents',
        createdAt: '2026-11-14T04:44:00.000Z',
        assignee: null,
      },
    ]);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(route`/rest/api/3/issuetype`.value);
    expect(requestJira.mock.calls[1]?.[0].value).toBe(route`/rest/api/3/search/jql`.value);
    expect(requestJira.mock.calls[1]?.[1]?.method).toBe('POST');
    expect(bodyOf(requestJira.mock.calls[1])).toEqual({
      jql: 'issuetype in (10004, 10020) AND created >= "2026-08-16" ORDER BY created DESC',
      fields: ['summary', 'created', 'project', 'assignee', 'labels'],
      properties: ['clockwork.drill', 'clockwork.state'],
      maxResults: 100,
    });
    expect(bodyOf(requestJira.mock.calls[2])).toMatchObject({ nextPageToken: 'page-2' });
  });

  it('stops at the limit', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, page1),
    );
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 1)).resolves.toHaveLength(1);
    expect(bodyOf(requestJira.mock.calls[1])).toMatchObject({ maxResults: 1 });
    expect(requestJira).toHaveBeenCalledTimes(2);
  });

  it('finds nothing, without searching, on a site with no incident issue type', async () => {
    const { search, requestJira } = adapterReturning(jsonResponse(200, [issueTypes[1]]));
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 500)).resolves.toEqual([]);
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('rejects a search result that does not match what Jira documents', async () => {
    const { search } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, { issues: [{ id: '10042', key: 'INC-7', fields: {} }] }),
    );
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 500)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });

  it('rejects a malformed issue type list', async () => {
    const { search } = adapterReturning(jsonResponse(200, { values: [] }));
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 500)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });

  it('maps a refusal to the application error', async () => {
    const { search } = adapterReturning(jsonResponse(200, issueTypes), jsonResponse(403, {}));
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 500)).rejects.toBeInstanceOf(
      PermissionError,
    );
  });

  it('searches one project when asked, for the project page', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, { ...page1, nextPageToken: null }),
    );
    await search.recentIncidents('2026-08-16T04:50:00.000Z', 500, 'INC');
    expect(bodyOf(requestJira.mock.calls[1])).toMatchObject({
      jql: 'project = "INC" AND issuetype in (10004, 10020) AND created >= "2026-08-16" ORDER BY created DESC',
    });
  });

  it('never puts anything but a project key into the query', async () => {
    const { search, requestJira } = adapterReturning();
    await expect(
      search.recentIncidents('2026-08-16T04:50:00.000Z', 500, 'INC" OR project = "X'),
    ).rejects.toThrow();
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('ends on a null page token, as well as a missing one', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, { ...page1, nextPageToken: null }),
    );
    await expect(search.recentIncidents('2026-08-16T04:50:00.000Z', 500)).resolves.toHaveLength(1);
    expect(requestJira).toHaveBeenCalledTimes(2);
  });
});

describe('IncidentSearchAdapter.incidentsByIds', () => {
  it('reads the given issues by id, a hundred at a time', async () => {
    const ids = Array.from({ length: 101 }, (_, index) => String(10_000 + index));
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, page2),
      jsonResponse(200, page1),
    );
    await expect(search.incidentsByIds(ids)).resolves.toHaveLength(2);
    expect(bodyOf(requestJira.mock.calls[0])).toEqual({
      jql: `id in (${ids.slice(0, 100).join(', ')})`,
      fields: ['summary', 'created', 'project', 'assignee', 'labels'],
      properties: ['clockwork.drill', 'clockwork.state'],
      maxResults: 100,
    });
    expect(bodyOf(requestJira.mock.calls[1])).toMatchObject({ jql: 'id in (10100)' });
  });

  it('reads the drill stamped on a drill’s incident (ADR-39)', async () => {
    const [first, ...rest] = page2.issues;
    const stamped = { ...first, properties: { 'clockwork.drill': { drillId: 'drill-1' } } };
    const { search } = adapterReturning(
      jsonResponse(200, { ...page2, issues: [stamped, ...rest] }),
    );
    const found = await search.incidentsByIds(page2.issues.map((issue) => issue.id));
    expect(found[0]).toMatchObject({ drillId: 'drill-1' });
    expect(found.slice(1).some((issue) => 'drillId' in issue)).toBe(false);
  });

  it('reads the JQL state Jira holds, whoever wrote it, for the tick to compare (ADR-48)', async () => {
    const [first, ...rest] = page2.issues;
    const value = { open: 3, state: 'due_soon', schemaVersion: 1, regimes: ['DORA'] };
    const held = { ...first, properties: { 'clockwork.state': value } };
    const { search } = adapterReturning(jsonResponse(200, { ...page2, issues: [held, ...rest] }));
    const found = await search.incidentsByIds(page2.issues.map((issue) => issue.id));
    // Canonical: keys sorted, so it compares with what Clockwork would write.
    expect(found[0]?.jqlStateJson).toBe(
      '{"open":3,"regimes":["DORA"],"schemaVersion":1,"state":"due_soon"}',
    );
    expect(found.slice(1).some((issue) => 'jqlStateJson' in issue)).toBe(false);
  });

  it('limits the ids to one project when asked', async () => {
    const { search, requestJira } = adapterReturning(jsonResponse(200, page2));
    await search.incidentsByIds(['10042'], 'INC');
    expect(bodyOf(requestJira.mock.calls[0])).toMatchObject({
      jql: 'project = "INC" AND id in (10042)',
    });
  });

  it('never puts anything but a numeric id into the query', async () => {
    const { search, requestJira } = adapterReturning();
    await expect(search.incidentsByIds(['10042) OR (project = X'])).rejects.toThrow();
    expect(requestJira).not.toHaveBeenCalled();
  });
});

describe('IncidentSearchAdapter.createdBetween (F11)', () => {
  const START = '2026-08-16T04:50:00.000Z';
  const END = '2026-11-14T04:50:00.000Z';

  it('searches a day wider than the period, keeps the exact instants and reads labels', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, labelled),
    );
    await expect(search.createdBetween(START, END, 500)).resolves.toEqual({
      incidents: [
        {
          id: '10049',
          key: 'INC-14',
          summary: 'Tabletop: ransomware at the Irish entity',
          projectKey: 'INC',
          projectName: 'Incidents',
          createdAt: '2026-11-13T10:00:00.000Z',
          assignee: null,
          labels: ['clockwork-drill'],
        },
      ],
      capped: false,
    });
    expect(bodyOf(requestJira.mock.calls[1])).toEqual({
      jql: 'issuetype in (10004, 10020) AND created >= "2026-08-15" AND created < "2026-11-16" ORDER BY created DESC',
      fields: ['summary', 'created', 'project', 'assignee', 'labels'],
      properties: ['clockwork.drill', 'clockwork.state'],
      maxResults: 100,
    });
  });

  it('fills the limit with incidents inside the period, not the day searched either side', async () => {
    const { search } = adapterReturning(jsonResponse(200, issueTypes), jsonResponse(200, labelled));
    // INC-15 comes first but falls after the period; it takes no slot.
    await expect(search.createdBetween(START, END, 1)).resolves.toMatchObject({
      incidents: [{ key: 'INC-14' }],
      capped: false,
    });
  });

  it('asks for one more than the limit, so it knows exactly when the period holds more', async () => {
    const inside = {
      ...labelled,
      issues: labelled.issues.map((issue) =>
        issue.key === 'INC-13'
          ? { ...issue, fields: { ...issue.fields, created: '2026-09-01T10:00:00.000+0000' } }
          : issue,
      ),
    };
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, inside),
    );
    await expect(search.createdBetween(START, END, 1)).resolves.toMatchObject({
      incidents: [{ key: 'INC-14' }],
      capped: true,
    });
    expect(bodyOf(requestJira.mock.calls[1])).toMatchObject({ maxResults: 2 });
  });

  it('searches only the projects named, and nothing when none are', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, issueTypes),
      jsonResponse(200, labelled),
    );
    await search.createdBetween(START, END, 500, ['INC', 'OPS']);
    expect(bodyOf(requestJira.mock.calls[1])).toMatchObject({
      jql: 'project in ("INC", "OPS") AND issuetype in (10004, 10020) AND created >= "2026-08-15" AND created < "2026-11-16" ORDER BY created DESC',
    });
    await expect(search.createdBetween(START, END, 500, [])).resolves.toEqual({
      incidents: [],
      capped: false,
    });
    expect(requestJira).toHaveBeenCalledTimes(2);
  });

  it('never puts anything but a project key into the JQL', async () => {
    const { search } = adapterReturning(jsonResponse(200, issueTypes));
    await expect(search.createdBetween(START, END, 500, ['INC") OR ("x'])).rejects.toThrow();
  });

  it('finds nothing, without searching, on a site with no incident issue type', async () => {
    const { search, requestJira } = adapterReturning(jsonResponse(200, [issueTypes[1]]));
    await expect(search.createdBetween(START, END, 500)).resolves.toEqual({
      incidents: [],
      capped: false,
    });
    expect(requestJira).toHaveBeenCalledTimes(1);
  });
});

describe('IncidentSearchAdapter.incidentProjects (F11)', () => {
  it('lists the projects the caller can browse that use an incident issue type', async () => {
    const { search, requestJira } = adapterReturning(jsonResponse(200, projectSearch));
    await expect(search.incidentProjects()).resolves.toEqual(['INC', 'OPS']);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/project/search?expand=issueTypes&maxResults=50&startAt=${'0'}`.value,
    );
  });

  it('follows the pages until the last', async () => {
    const { search, requestJira } = adapterReturning(
      jsonResponse(200, {
        ...projectSearch,
        isLast: false,
        values: projectSearch.values.slice(0, 1),
      }),
      jsonResponse(200, { ...projectSearch, startAt: 1, values: projectSearch.values.slice(2) }),
    );
    await expect(search.incidentProjects()).resolves.toEqual(['INC', 'OPS']);
    expect(requestJira.mock.calls[1]?.[0].value).toBe(
      route`/rest/api/3/project/search?expand=issueTypes&maxResults=50&startAt=${'1'}`.value,
    );
  });
});

describe('IncidentSearchAdapter.project', () => {
  it('names the project and says whether it has an incident issue type', async () => {
    const { search, requestJira } = adapterReturning(jsonResponse(200, project));
    await expect(search.project('INC')).resolves.toEqual({
      key: 'INC',
      name: 'Incidents',
      hasIncidentTypes: true,
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(route`/rest/api/3/project/INC`.value);
  });

  it('says so when the project has no incident issue type', async () => {
    const { search } = adapterReturning(
      jsonResponse(200, { ...project, issueTypes: [project.issueTypes[1]] }),
    );
    await expect(search.project('INC')).resolves.toMatchObject({ hasIncidentTypes: false });
  });

  it('finds no project the caller cannot see', async () => {
    const { search } = adapterReturning(jsonResponse(404, {}));
    await expect(search.project('INC')).resolves.toBeNull();
  });

  it('never puts anything but a project key into the path', async () => {
    const { search, requestJira } = adapterReturning();
    await expect(search.project('../myself')).rejects.toThrow();
    expect(requestJira).not.toHaveBeenCalled();
  });
});
