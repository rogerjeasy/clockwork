import { describe, expect, it } from 'vitest';
import { saveProfile } from './v1/settings';
import { getRoles, saveRoles } from './v2/settings';

const KEY = '5b6f0b1e-2a3c-4d5e-8f90-123456789abc';

describe('v1 settings contracts (F1.1)', () => {
  it('names each mapped principal with whether Jira still has it', () => {
    const view = getRoles.output.safeParse({
      roles: [
        {
          role: 'legal',
          holding: 'mapped',
          principals: [{ kind: 'group', groupId: 'g-1', name: 'legal', found: false }],
        },
      ],
      changed: { version: 2, at: '2026-11-14T02:00:00.000Z', by: 'acc-admin' },
      people: [],
    });
    expect(view.success).toBe(true);
  });

  it('takes principals by id only: the server looks up their names', () => {
    const input = (principal: unknown) =>
      saveRoles.input.safeParse({
        roles: { legal: [principal] },
        expectedVersion: 0,
        idempotencyKey: KEY,
      }).success;
    expect(input({ kind: 'group', groupId: 'g-1' })).toBe(true);
    expect(input({ kind: 'group', groupId: 'g-1', name: 'spoofed' })).toBe(false);
    expect(input({ kind: 'project_role', roleId: 10100 })).toBe(true);
  });

  it('maps Executive and Auditor since they read the evidence (F7 V2), and nothing else', () => {
    const roles = (mapping: unknown) =>
      saveRoles.input.safeParse({ roles: mapping, expectedVersion: 0, idempotencyKey: KEY })
        .success;
    expect(roles({ executive: [], auditor: [] })).toBe(true);
    expect(roles({ responder: [] })).toBe(false);
    expect(saveRoles.key).toBe('v2.roles.save');
  });

  it('validates the profile to save as a stored profile, and a reason only when given', () => {
    const base = { expectedVersion: 0, idempotencyKey: KEY, reason: null };
    expect(saveProfile.input.safeParse({ ...base, profile: { schemaVersion: 1 } }).success).toBe(
      false,
    );
    expect(
      saveProfile.input.safeParse({
        ...base,
        reason: '  ',
        profile: {
          schemaVersion: 1,
          name: 'Contoso',
          entities: [
            {
              id: 'contoso',
              name: 'Contoso Ltd',
              country: 'IE',
              zone: 'Europe/Dublin',
              calendar: 'ie-public',
              sectorTags: [],
              jurisdictions: [],
              regulators: {},
            },
          ],
        },
      }).success,
    ).toBe(false);
  });

  it('refuses a profile larger than its views carry', () => {
    const entity = (n: number) => ({
      id: `e-${String(n)}`,
      name: `Entity ${String(n)}`,
      country: 'IE',
      zone: 'Europe/Dublin',
      calendar: 'ie-public',
      sectorTags: [],
      jurisdictions: [],
      regulators: {},
    });
    const input = (entities: unknown[], name = 'Contoso') =>
      saveProfile.input.safeParse({
        expectedVersion: 0,
        idempotencyKey: KEY,
        reason: null,
        profile: { schemaVersion: 1, name, entities },
      }).success;
    expect(input(Array.from({ length: 50 }, (_, n) => entity(n)))).toBe(true);
    expect(input(Array.from({ length: 51 }, (_, n) => entity(n)))).toBe(false);
    expect(input([entity(1)], 'x'.repeat(201))).toBe(false);
    expect(input([{ ...entity(1), name: 'x'.repeat(201) }])).toBe(false);
    expect(
      input([{ ...entity(1), sectorTags: Array.from({ length: 51 }, (_, n) => `t${String(n)}`) }]),
    ).toBe(false);
    expect(
      input([
        {
          ...entity(1),
          regulators: { dora: { name: 'x'.repeat(201), shortName: 'X', zone: 'UTC' } },
        },
      ]),
    ).toBe(false);
  });
});

describe('the Confluence record on the Setup page (F7 C9)', () => {
  it('says where the record stands, and older readers do without it', async () => {
    const { getSetup } = await import('./v2/settings');
    const { grantRecordAccess } = await import('./v1/record');
    const record = {
      status: 'ready',
      space: {
        key: 'CWRR',
        url: 'https://x.atlassian.net/wiki/spaces/CWRR',
        managedAccess: true,
        readerGroups: 2,
      },
      projectRolesOnly: false,
    };
    expect(getSetup.output.shape.record.parse(record)).toEqual(record);
    expect(getSetup.output.shape.record.parse(undefined)).toBeUndefined();
    expect(getSetup.output.shape.record.safeParse({ ...record, status: 'broken' }).success).toBe(
      false,
    );
    expect(grantRecordAccess.key).toBe('v1.record.grantAccess');
    expect(grantRecordAccess.input.safeParse({}).success).toBe(false);
  });
});
