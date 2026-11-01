import type { Principal, RoleMapping } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import {
  heldBy,
  inProjectRole,
  mappedProjectRoleIds,
  resolveRoles,
  siteRoles,
  type Membership,
} from './roles';

const group = (groupId: string): Principal => ({ kind: 'group', groupId, name: groupId });
const projectRole = (roleId: number): Principal => ({
  kind: 'project_role',
  roleId,
  name: `Role ${String(roleId)}`,
});
const mapping = (roles: RoleMapping['roles']): RoleMapping => ({ schemaVersion: 1, roles });
const member = (overrides: Partial<Membership> = {}): Membership => ({
  groupIds: [],
  projectRoleIds: [],
  projectAdmin: false,
  ...overrides,
});

describe('resolveRoles (F1.1 P3)', () => {
  it('keeps the bootstrap while nothing is mapped: project admins act for Compliance, Legal and DPO', () => {
    expect(resolveRoles(null, member({ projectAdmin: true }))).toEqual([
      { role: 'compliance', via: 'project_admin' },
      { role: 'legal', via: 'project_admin' },
      { role: 'dpo', via: 'project_admin' },
    ]);
    expect(resolveRoles(mapping({}), member())).toEqual([]);
  });

  it('grants Executive and Auditor only through their mapping, never to project admins (F7 V2)', () => {
    const roles = mapping({ auditor: [group('g-audit')], executive: [projectRole(10300)] });
    expect(resolveRoles(roles, member({ groupIds: ['g-audit'], projectRoleIds: [10300] }))).toEqual(
      [
        { role: 'executive', via: 'mapping' },
        { role: 'auditor', via: 'mapping' },
      ],
    );
    const bootstrap = resolveRoles(null, member({ projectAdmin: true })).map((held) => held.role);
    expect(bootstrap).not.toContain('executive');
    expect(bootstrap).not.toContain('auditor');
  });

  it('grants a mapped role through a group or a project role on this project', () => {
    const roles = mapping({ legal: [group('g-legal')], account: [projectRole(10200)] });
    expect(resolveRoles(roles, member({ groupIds: ['g-legal'] }))).toEqual([
      { role: 'legal', via: 'mapping' },
    ]);
    expect(resolveRoles(roles, member({ projectRoleIds: [10200] }))).toEqual([
      { role: 'account', via: 'mapping' },
    ]);
  });

  it('ends the bootstrap one role at a time: a mapped role no longer falls to project admins', () => {
    const roles = mapping({ legal: [group('g-legal')] });
    expect(resolveRoles(roles, member({ projectAdmin: true }))).toEqual([
      { role: 'compliance', via: 'project_admin' },
      { role: 'dpo', via: 'project_admin' },
    ]);
  });

  it('treats a role mapped to nothing as unmapped', () => {
    expect(resolveRoles(mapping({ dpo: [] }), member({ projectAdmin: true }))).toContainEqual({
      role: 'dpo',
      via: 'project_admin',
    });
  });

  it('never gives the Account Owner to project admins', () => {
    const roles = resolveRoles(null, member({ projectAdmin: true })).map((held) => held.role);
    expect(roles).not.toContain('account');
  });
});

describe('siteRoles (F1.1 P2)', () => {
  it('counts only group grants, never project roles or the bootstrap', () => {
    const roles = mapping({ compliance: [group('g-c'), projectRole(1)], legal: [projectRole(2)] });
    expect(siteRoles(roles, ['g-c'])).toEqual(['compliance']);
    expect(siteRoles(roles, [])).toEqual([]);
    expect(siteRoles(null, ['g-c'])).toEqual([]);
  });
});

describe('mappedProjectRoleIds', () => {
  it('lists each project role the mapping names once, so only those are read', () => {
    const roles = mapping({
      compliance: [projectRole(3), group('g')],
      legal: [projectRole(3), projectRole(4)],
    });
    expect(mappedProjectRoleIds(roles)).toEqual([3, 4]);
    expect(mappedProjectRoleIds(null)).toEqual([]);
  });
});

describe('inProjectRole', () => {
  const actors = { accountIds: ['acc-1'], groupIds: ['g-team'] };
  it('holds a project role as a user actor or through one of its group actors', () => {
    expect(inProjectRole(actors, 'acc-1', [])).toBe(true);
    expect(inProjectRole(actors, 'acc-2', ['g-team'])).toBe(true);
    expect(inProjectRole(actors, 'acc-2', ['g-other'])).toBe(false);
  });
});

describe('heldBy', () => {
  it('says how a role is held today: mapped principals, project admins, or nobody', () => {
    const roles = mapping({ legal: [group('g-legal')] });
    expect(heldBy(roles, 'legal')).toEqual({ kind: 'mapped', principals: [group('g-legal')] });
    expect(heldBy(roles, 'compliance')).toEqual({ kind: 'project_admins' });
    expect(heldBy(null, 'account')).toEqual({ kind: 'nobody' });
  });
});
