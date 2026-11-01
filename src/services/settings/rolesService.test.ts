import type { RoleMapping } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { RuleError, ValidationError } from '../../platform/errors';
import { key } from '../../testing/draftFixtures';
import { createMemorySettingStore } from '../../testing/fakes';
import { createFakeDirectory, fakeUsers } from '../../testing/settingsFakes';
import { createRolesService } from './rolesService';

const NOW = '2026-11-14T02:00:00.000Z';
const sha256 = (text: string) => String(text.length).padStart(64, '0');

function setup(initial: RoleMapping | null = null, users: Parameters<typeof fakeUsers>[0] = []) {
  const mapping = createMemorySettingStore<RoleMapping>(initial, '2026-11-01T00:00:00.000Z');
  const service = createRolesService({
    mapping,
    directory: createFakeDirectory(),
    jira: fakeUsers(users),
    sha256,
    now: () => NOW,
  });
  return { service, mapping };
}

const legal: RoleMapping = {
  schemaVersion: 1,
  roles: {
    legal: [
      { kind: 'group', groupId: 'g-legal', name: 'legal (old name)' },
      { kind: 'group', groupId: 'g-gone', name: 'deleted-group' },
      { kind: 'project_role', roleId: 10100, name: 'Compliance' },
      { kind: 'project_role', roleId: 99999, name: 'Retired role' },
    ],
  },
};

describe('RolesService.get (F1.1 P3)', () => {
  it('says how each role is held while nothing is mapped', async () => {
    const view = await setup().service.get();
    expect(view.roles.map(({ role, holding }) => [role, holding])).toEqual([
      ['compliance', 'project_admins'],
      ['legal', 'project_admins'],
      ['dpo', 'project_admins'],
      ['account', 'nobody'],
      // Evidence readers have no stand-in either (F7 V2).
      ['executive', 'nobody'],
      ['auditor', 'nobody'],
    ]);
    expect(view.changed).toBeNull();
  });

  it('names mapped groups and project roles as Jira names them now, and flags those Jira no longer has', async () => {
    const { roles } = await setup(legal).service.get();
    expect(roles[1]).toEqual({
      role: 'legal',
      holding: 'mapped',
      principals: [
        { kind: 'group', groupId: 'g-legal', name: 'company-legal', found: true },
        { kind: 'group', groupId: 'g-gone', name: 'deleted-group', found: false },
        { kind: 'project_role', roleId: 10100, name: 'Compliance', found: true },
        { kind: 'project_role', roleId: 99999, name: 'Retired role', found: false },
      ],
    });
  });
});

describe('RolesService.save (F1.1 P3, P5)', () => {
  it('maps roles by id, with the names Jira gives them, and records who changed them', async () => {
    const { service, mapping } = setup(null, [
      { accountId: 'acc-admin', displayName: 'Ana Admin' },
    ]);
    const view = await service.save('acc-admin', {
      roles: {
        legal: [{ kind: 'group', groupId: 'g-legal' }],
        account: [{ kind: 'project_role', roleId: 10100 }],
        dpo: [],
      },
      expectedVersion: 0,
      idempotencyKey: key(),
    });
    expect(mapping.saved[0]?.doc).toEqual({
      schemaVersion: 1,
      roles: {
        legal: [{ kind: 'group', groupId: 'g-legal', name: 'company-legal' }],
        account: [{ kind: 'project_role', roleId: 10100, name: 'Compliance' }],
      },
    });
    expect(view.changed).toEqual({ version: 1, at: NOW, by: 'acc-admin' });
    expect(view.people).toEqual([{ accountId: 'acc-admin', displayName: 'Ana Admin' }]);
    expect(view.roles.find((r) => r.role === 'dpo')?.holding).toBe('project_admins');
  });

  it('refuses a group or project role Jira does not have', async () => {
    const { service } = setup();
    const save = (
      principal: { kind: 'group'; groupId: string } | { kind: 'project_role'; roleId: number },
    ) =>
      service.save('acc-admin', {
        roles: { legal: [principal] },
        expectedVersion: 0,
        idempotencyKey: key(),
      });
    await expect(save({ kind: 'group', groupId: 'g-nope' })).rejects.toThrow(
      /One of the groups no longer exists in Jira/,
    );
    await expect(save({ kind: 'project_role', roleId: 4242 })).rejects.toThrow(
      /One of the project roles no longer exists in Jira/,
    );
  });

  it('keeps principals already mapped as they are, even one Jira no longer has', async () => {
    const { service, mapping } = setup(legal);
    const refs = (legal.roles.legal ?? []).map((p) =>
      p.kind === 'group'
        ? { kind: 'group' as const, groupId: p.groupId }
        : { kind: 'project_role' as const, roleId: p.roleId },
    );
    await service.save('acc-admin', {
      roles: { legal: refs, compliance: [{ kind: 'group', groupId: 'g-compliance' }] },
      expectedVersion: 0,
      idempotencyKey: key(),
    });
    expect(mapping.saved[0]?.doc.roles.legal).toEqual(legal.roles.legal);
    expect(mapping.saved[0]?.doc.roles.compliance).toEqual([
      { kind: 'group', groupId: 'g-compliance', name: 'compliance-team' },
    ]);
  });

  it('refuses a save that changes nothing, so the history holds only changes', async () => {
    const { service } = setup(legal);
    const refs = (legal.roles.legal ?? []).map((p) =>
      p.kind === 'group'
        ? { kind: 'group' as const, groupId: p.groupId }
        : { kind: 'project_role' as const, roleId: p.roleId },
    );
    await expect(
      service.save('acc-admin', {
        roles: { legal: refs },
        expectedVersion: 0,
        idempotencyKey: key(),
      }),
    ).rejects.toThrow('Nothing changed.');
  });

  it('refuses the same group twice for one role', async () => {
    const { service } = setup();
    const group = { kind: 'group' as const, groupId: 'g-legal' };
    const saving = service.save('acc-admin', {
      roles: { legal: [group, group] },
      expectedVersion: 0,
      idempotencyKey: key(),
    });
    await expect(saving).rejects.toBeInstanceOf(ValidationError);
    await expect(saving).rejects.toThrow('Legal Approver names group "g-legal" twice');
  });

  it('refuses a save on top of a mapping someone changed since', async () => {
    const { service } = setup(legal);
    await expect(
      service.save('acc-admin', { roles: {}, expectedVersion: 3, idempotencyKey: key() }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('shows the roles without names when Jira will not say who changed them', async () => {
    const { service } = setup(null, 'forbidden');
    const view = await service.save('acc-admin', {
      roles: { legal: [{ kind: 'group', groupId: 'g-legal' }] },
      expectedVersion: 0,
      idempotencyKey: key(),
    });
    expect(view.people).toEqual([]);
  });
});

describe('RolesService.search', () => {
  it('finds groups by name and project roles whose name contains the query', async () => {
    await expect(setup().service.search({ query: 'comp' })).resolves.toEqual({
      groups: [
        { groupId: 'g-compliance', name: 'compliance-team' },
        { groupId: 'g-legal', name: 'company-legal' },
      ],
      projectRoles: [{ roleId: 10100, name: 'Compliance', description: 'Compliance owners' }],
    });
  });
});
