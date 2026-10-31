import { describe, expect, it } from 'vitest';
import { parseRoleMapping } from './roles';

const group = (groupId: string, name = groupId) => ({ kind: 'group', groupId, name });
const projectRole = (roleId: number, name = `Role ${String(roleId)}`) => ({
  kind: 'project_role',
  roleId,
  name,
});

const issuesOf = (input: unknown) => {
  const result = parseRoleMapping(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('parseRoleMapping (F1.1 P3)', () => {
  it('maps roles to groups and project roles, leaving unmapped roles out', () => {
    const result = parseRoleMapping({
      schemaVersion: 1,
      roles: { compliance: [group('g-1', 'compliance-team'), projectRole(10100)] },
    });
    expect(result.success && result.data.roles.compliance).toHaveLength(2);
    expect(result.success && result.data.roles.legal).toBeUndefined();
  });

  it('refuses a role that grants nothing today, and more than 10 principals', () => {
    expect(issuesOf({ schemaVersion: 1, roles: { auditor: [group('g-1')] } })).not.toEqual([]);
    const many = Array.from({ length: 11 }, (_, i) => group(`g-${String(i)}`));
    expect(issuesOf({ schemaVersion: 1, roles: { legal: many } })).not.toEqual([]);
  });

  it('refuses the same group or project role twice for one role', () => {
    expect(
      issuesOf({ schemaVersion: 1, roles: { legal: [group('g-1'), group('g-1', 'again')] } }),
    ).toEqual(['Legal Approver names group "g-1" twice']);
    expect(
      issuesOf({ schemaVersion: 1, roles: { dpo: [projectRole(7), projectRole(7)] } }),
    ).toEqual(['DPO names project role 7 twice']);
  });
});
