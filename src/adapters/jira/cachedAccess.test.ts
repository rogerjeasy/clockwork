import { describe, expect, it, vi } from 'vitest';
import type { AccessPort, ProjectAccess } from '../../ports/access';
import { createCachedAccess } from './cachedAccess';

const ADMIN: ProjectAccess = {
  roles: ['compliance'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};

function setup() {
  let now = 0;
  const forProject = vi.fn<AccessPort['forProject']>(() => Promise.resolve(ADMIN));
  const holders = vi.fn<AccessPort['holders']>(() => Promise.resolve(['acc-priya']));
  const access = createCachedAccess({ forProject, holders }, { ttlMs: 300_000, now: () => now });
  return { access, forProject, holders, advance: (ms: number) => (now += ms) };
}

const tomasz = { accountId: 'acc-tomasz', projectKey: 'INC' };

describe('createCachedAccess (ARCHITECTURE.md §15: roles cached for 5 minutes)', () => {
  it('asks once per account and project within the time to live', async () => {
    const { access, forProject, advance } = setup();
    await access.forProject(tomasz);
    advance(299_999);
    await expect(access.forProject(tomasz)).resolves.toEqual(ADMIN);
    expect(forProject).toHaveBeenCalledTimes(1);
  });

  it('asks again once the answer has expired', async () => {
    const { access, forProject, advance } = setup();
    await access.forProject(tomasz);
    advance(300_000);
    await access.forProject(tomasz);
    expect(forProject).toHaveBeenCalledTimes(2);
  });

  it('never shares an answer between people or projects', async () => {
    const { access, forProject } = setup();
    await access.forProject(tomasz);
    await access.forProject({ accountId: 'acc-priya', projectKey: 'INC' });
    await access.forProject({ accountId: 'acc-tomasz', projectKey: 'OPS' });
    expect(forProject).toHaveBeenCalledTimes(3);
  });

  it('shares one request between callers waiting at the same time', async () => {
    const { access, forProject } = setup();
    await Promise.all([access.forProject(tomasz), access.forProject(tomasz)]);
    expect(forProject).toHaveBeenCalledTimes(1);
  });

  it('does not remember a failure', async () => {
    const { access, forProject } = setup();
    forProject.mockRejectedValueOnce(new Error('Jira down'));
    await expect(access.forProject(tomasz)).rejects.toThrow('Jira down');
    await expect(access.forProject(tomasz)).resolves.toEqual(ADMIN);
  });

  it('asks for the holders of a role every time: a request for approval is rare and must be current', async () => {
    const { access, holders } = setup();
    const request = { projectKey: 'INC', roles: ['legal' as const] };
    await access.holders(request);
    await expect(access.holders(request)).resolves.toEqual(['acc-priya']);
    expect(holders).toHaveBeenCalledTimes(2);
  });
});
