import type { Principal, RoleMapping } from '@clockwork/shared';
import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createJiraAccessAdapter } from './accessAdapter';
import groupMembers from './fixtures/group-members.json';
import myselfGroups from './fixtures/myself-groups.json';
import projectAdmin from './fixtures/mypermissions-project-admin.json';
import projectAdmins from './fixtures/permission-search-project-admins.json';
import roleActors from './fixtures/project-role-actors.json';

const COMPLIANCE_GROUP = '276f955c-63d7-42c8-9520-92d01dca0625';
const DEVELOPERS_GROUP = '952d12c3-5b5b-4d04-bb32-44d383afc4b2';
const ME = '5b10a2844c20165700ede21g';

const withPermissions = (projectAdminHas: boolean, jiraAdminHas: boolean, editHas = false) => ({
  permissions: {
    EDIT_ISSUES: { ...projectAdmin.permissions.EDIT_ISSUES, havePermission: editHas },
    ADMINISTER_PROJECTS: {
      ...projectAdmin.permissions.ADMINISTER_PROJECTS,
      havePermission: projectAdminHas,
    },
    ADMINISTER: { ...projectAdmin.permissions.ADMINISTER, havePermission: jiraAdminHas },
  },
});

type Responder = (path: string) => ResponseLike | undefined;

/** Answers each request by its path; asks fail loudly when a test forgot one. */
function adapter(
  responses: { user?: Responder; app?: Responder },
  mapping: RoleMapping | null = null,
) {
  const answer = (responder: Responder | undefined) =>
    vi.fn<(r: Route) => Promise<ResponseLike>>((r) => {
      const response = responder?.(r.value);
      if (!response) throw new Error(`unexpected request ${r.value}`);
      return Promise.resolve(response);
    });
  const requestJira = answer(responses.user);
  const requestJiraAsApp = answer(responses.app);
  const access = createJiraAccessAdapter({
    requestJira,
    requestJiraAsApp,
    mapping: () => Promise.resolve(mapping),
    http: instantRetries(),
  });
  return { access, requestJira, requestJiraAsApp };
}

const user =
  (permissions: unknown = projectAdmin, groups: unknown = myselfGroups): Responder =>
  (path) => {
    if (path.startsWith('/rest/api/3/mypermissions')) return jsonResponse(200, permissions);
    if (path.startsWith('/rest/api/3/myself')) return jsonResponse(200, groups);
    if (path.startsWith('/rest/api/3/user/permission/search')) {
      return jsonResponse(200, projectAdmins);
    }
    return undefined;
  };

const app =
  (actors: unknown = roleActors, members: unknown = groupMembers): Responder =>
  (path) => {
    if (path.startsWith('/rest/api/3/project/INC/role/')) return jsonResponse(200, actors);
    if (path.startsWith('/rest/api/3/group/member')) return jsonResponse(200, members);
    return undefined;
  };

const group = (groupId: string): Principal => ({ kind: 'group', groupId, name: groupId });
const projectRole = (roleId: number): Principal => ({ kind: 'project_role', roleId, name: 'R' });
const mapping = (roles: RoleMapping['roles']): RoleMapping => ({ schemaVersion: 1, roles });
const forProject = { accountId: ME, projectKey: 'INC' };

describe('JiraAccessAdapter.forProject (F1.1 P3)', () => {
  it('asks Jira, as the user, for the admin and edit permissions in one call', async () => {
    const { access, requestJira } = adapter({ user: user() });
    await access.forProject(forProject);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/mypermissions?projectKey=INC&permissions=ADMINISTER_PROJECTS,ADMINISTER,EDIT_ISSUES',
    );
  });

  it('gives a project admin the deciding roles while no roles are mapped, reading nothing else', async () => {
    const { access, requestJira } = adapter({ user: user() });
    await expect(access.forProject(forProject)).resolves.toEqual({
      roles: ['compliance', 'legal', 'dpo'],
      source: 'project_admin',
      jiraAdmin: false,
      canEditIssues: true,
    });
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('gives everyone else no Clockwork role, but reports a Jira admin as such', async () => {
    const { access } = adapter({ user: user(withPermissions(false, true)) });
    await expect(access.forProject(forProject)).resolves.toEqual({
      roles: [],
      source: 'none',
      jiraAdmin: true,
      canEditIssues: false,
    });
  });

  it('reports a responder who may edit the incident, so they can record its impact', async () => {
    const { access } = adapter({ user: user(withPermissions(false, false, true)) });
    await expect(access.forProject(forProject)).resolves.toMatchObject({
      roles: [],
      canEditIssues: true,
    });
  });

  it('grants a role mapped to one of the caller’s groups', async () => {
    const roles = mapping({ legal: [group(COMPLIANCE_GROUP)] });
    const { access, requestJira } = adapter({ user: user(withPermissions(false, false)) }, roles);
    await expect(access.forProject(forProject)).resolves.toMatchObject({
      roles: ['legal'],
      source: 'mapped',
    });
    expect(requestJira.mock.calls.map(([r]) => r.value)).toContain(
      '/rest/api/3/myself?expand=groups',
    );
  });

  it('reads a mapped project role’s members as the app, and grants it through a group actor', async () => {
    const roles = mapping({ account: [projectRole(10100)] });
    const { access, requestJiraAsApp } = adapter(
      { user: user(withPermissions(false, false)), app: app() },
      roles,
    );
    // The caller is in jira-developers, which the role names as a group actor.
    await expect(access.forProject(forProject)).resolves.toMatchObject({ roles: ['account'] });
    expect(requestJiraAsApp.mock.calls[0]?.[0].value).toBe('/rest/api/3/project/INC/role/10100');
  });

  it('keeps the bootstrap for unmapped roles beside mapped ones', async () => {
    const roles = mapping({ legal: [group('someone-else')] });
    const { access } = adapter({ user: user() }, roles);
    await expect(access.forProject(forProject)).resolves.toMatchObject({
      roles: ['compliance', 'dpo'],
      source: 'project_admin',
    });
  });

  it('treats a project role the project no longer has as held by nobody', async () => {
    const roles = mapping({ account: [projectRole(10100)] });
    const gone: Responder = () => jsonResponse(404, {});
    const { access } = adapter({ user: user(withPermissions(false, false)), app: gone }, roles);
    await expect(access.forProject(forProject)).resolves.toMatchObject({ roles: [] });
  });

  it('treats a project the user cannot see as not found', async () => {
    const { access } = adapter({ user: () => jsonResponse(404, {}) });
    await expect(access.forProject(forProject)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects a body that does not match what Jira documents', async () => {
    const odd = { permissions: { ADMINISTER_PROJECTS: { havePermission: 'yes' } } };
    await expect(adapter({ user: user(odd) }).access.forProject(forProject)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    const roles = mapping({ legal: [group(COMPLIANCE_GROUP)] });
    const noGroups = adapter({ user: user(projectAdmin, { groups: 'none' }) }, roles);
    await expect(noGroups.access.forProject(forProject)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    const account = mapping({ account: [projectRole(10100)] });
    const oddActors = adapter({ user: user(), app: app({ actors: 'none' }) }, account);
    await expect(oddActors.access.forProject(forProject)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });
});

describe('JiraAccessAdapter.forSite (F1.1 P2)', () => {
  it('counts only roles granted through groups, and whether the caller is a Jira admin', async () => {
    const roles = mapping({ compliance: [group(COMPLIANCE_GROUP)], legal: [projectRole(10100)] });
    const { access, requestJira } = adapter({ user: user(withPermissions(false, true)) }, roles);
    await expect(access.forSite({ accountId: ME })).resolves.toEqual({
      roles: ['compliance'],
      jiraAdmin: true,
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/mypermissions?permissions=ADMINISTER',
    );
  });

  it('reads no groups when no role is mapped to one', async () => {
    const { access, requestJira } = adapter({ user: user(withPermissions(false, false)) });
    await expect(access.forSite({ accountId: ME })).resolves.toEqual({
      roles: [],
      jiraAdmin: false,
    });
    expect(requestJira).toHaveBeenCalledTimes(1);
  });
});

describe('JiraAccessAdapter.jiraAdmin (F1.1 P1)', () => {
  it('asks only Jira, so an unreadable role mapping never locks admins out of the page that fixes it', async () => {
    const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>(() =>
      Promise.resolve(jsonResponse(200, withPermissions(false, true))),
    );
    const access = createJiraAccessAdapter({
      requestJira,
      requestJiraAsApp: requestJira,
      mapping: () => Promise.reject(new Error('unreadable mapping')),
      http: instantRetries(),
    });
    await expect(access.jiraAdmin({ accountId: ME })).resolves.toBe(true);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/mypermissions?permissions=ADMINISTER',
    );
  });
});

describe('JiraAccessAdapter.holders (F6.2 R2, F1.1 P3)', () => {
  it('finds the active people who administer the project, while project admins act for the role', async () => {
    const { access, requestJira } = adapter({ user: user() });
    await expect(access.holders({ projectKey: 'INC', roles: ['legal'] })).resolves.toEqual([
      'acc-priya',
      'acc-tomasz',
    ]);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/user/permission/search?permissions=ADMINISTER_PROJECTS&projectKey=INC&maxResults=100',
    );
  });

  it('finds nobody, without asking Jira, for a role no one holds', async () => {
    const { access, requestJira } = adapter({ user: user() });
    await expect(access.holders({ projectKey: 'INC', roles: ['account'] })).resolves.toEqual([]);
    await expect(access.holders({ projectKey: 'INC', roles: ['executive'] })).resolves.toEqual([]);
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('finds the active people of mapped groups and project roles, read as the app', async () => {
    const roles = mapping({ legal: [group(COMPLIANCE_GROUP), projectRole(10100)] });
    const { access, requestJiraAsApp } = adapter({ user: user(), app: app() }, roles);
    // Mia from the group (Will is inactive, the bot is an app); the role's user
    // actor, and the members of its group actor.
    await expect(access.holders({ projectKey: 'INC', roles: ['legal'] })).resolves.toEqual([
      ME,
      '5b10a0effa615349cb016cd9',
    ]);
    const paths = requestJiraAsApp.mock.calls.map(([r]) => r.value);
    expect(paths).toContain(
      `/rest/api/3/group/member?groupId=${COMPLIANCE_GROUP}&includeInactiveUsers=false&maxResults=50`,
    );
    expect(paths).toContain(
      `/rest/api/3/group/member?groupId=${DEVELOPERS_GROUP}&includeInactiveUsers=false&maxResults=50`,
    );
  });

  it('finds nobody in a mapped group Jira no longer has, and still asks the rest', async () => {
    const roles = mapping({ legal: [group('g-deleted'), projectRole(10100)] });
    const gone: Responder = (path) =>
      path.includes('groupId=g-deleted') ? jsonResponse(404, {}) : app()(path);
    const { access } = adapter({ user: user(), app: gone }, roles);
    await expect(access.holders({ projectKey: 'INC', roles: ['legal'] })).resolves.toEqual([
      '5b10a0effa615349cb016cd9',
      ME,
    ]);
  });

  it('reports Jira unavailable when an answer has another shape', async () => {
    const odd: Responder = () => jsonResponse(200, { values: [] });
    await expect(
      adapter({ user: odd }).access.holders({ projectKey: 'INC', roles: ['legal'] }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    const roles = mapping({ legal: [group(COMPLIANCE_GROUP)] });
    const oddMembers = adapter({ user: user(), app: app(roleActors, { values: 'x' }) }, roles);
    await expect(
      oddMembers.access.holders({ projectKey: 'INC', roles: ['legal'] }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
