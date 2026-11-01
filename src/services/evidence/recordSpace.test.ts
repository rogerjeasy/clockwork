import type { RoleMapping } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { RuleError } from '../../platform/errors';
import type { ConfluenceReach } from '../../ports/confluence';
import { createFakeConfluence, createMemoryRecordState } from '../../testing/recordFakes';
import { createRecordSpace, RECORD_SPACE } from './recordSpace';

const NOW = '2026-11-14T06:00:00.000Z';
const group = (groupId: string) => ({ kind: 'group' as const, groupId, name: groupId });
const MAPPING: RoleMapping = {
  schemaVersion: 1,
  roles: {
    compliance: [group('g-compliance')],
    auditor: [group('g-audit'), { kind: 'project_role', roleId: 10300, name: 'Auditors' }],
    account: [group('g-accounts')],
  },
};

function space(options: { reach?: ConfluenceReach; mapping?: RoleMapping | null } = {}) {
  const confluence = createFakeConfluence(options.reach);
  const state = createMemoryRecordState();
  const keeper = createRecordSpace({
    confluence: confluence.port,
    state,
    roleMapping: () => Promise.resolve(options.mapping === undefined ? MAPPING : options.mapping),
    now: () => NOW,
  });
  return { keeper, confluence, state };
}

describe('RecordSpace.siteView (F7 C9)', () => {
  it('says Confluence is not connected, without creating anything', async () => {
    const { keeper, confluence, state } = space({ reach: { status: 'unavailable' } });
    await expect(keeper.siteView()).resolves.toEqual({
      status: 'not_connected',
      space: null,
      projectRolesOnly: false,
    });
    expect(confluence.spaces).toEqual([]);
    await expect(state.reach()).resolves.toEqual({ status: 'unavailable', at: NOW });
  });

  it('says the space is still to come while none exists', async () => {
    const { keeper } = space();
    await expect(keeper.siteView()).resolves.toMatchObject({ status: 'not_created', space: null });
  });

  it('describes the space and how many groups read it, once it exists', async () => {
    const { keeper } = space();
    await keeper.grantAccess('acc-ana');
    await expect(keeper.siteView()).resolves.toEqual({
      status: 'ready',
      space: {
        key: RECORD_SPACE.key,
        url: 'https://wiki/spaces/CWRR',
        managedAccess: true,
        readerGroups: 2,
      },
      projectRolesOnly: false,
    });
  });

  it('flags an evidence role held through project roles alone, which Confluence cannot grant', async () => {
    const { keeper } = space({
      mapping: {
        schemaVersion: 1,
        roles: { executive: [{ kind: 'project_role', roleId: 1, name: 'Board' }] },
      },
    });
    await expect(keeper.siteView()).resolves.toMatchObject({ projectRolesOnly: true });
  });
});

describe('RecordSpace.grantAccess (F7 C9)', () => {
  it('creates the space when needed and makes the Jira admin its admin', async () => {
    const { keeper, confluence, state } = space();
    await keeper.grantAccess('acc-ana');
    expect(confluence.spaces).toHaveLength(1);
    expect(confluence.spaces[0]).toMatchObject({
      readers: ['g-compliance', 'g-audit'],
      admins: ['acc-ana'],
    });
    await expect(state.space()).resolves.toMatchObject({ managedAccess: true });
  });

  it('refuses where Confluence is not connected, saying what to do', async () => {
    const { keeper } = space({ reach: { status: 'unavailable' } });
    await expect(keeper.grantAccess('acc-ana')).rejects.toBeInstanceOf(RuleError);
  });

  it('refuses on a private space, whose access only Confluence can change', async () => {
    const { keeper } = space({
      reach: { status: 'available', mode: 'legacy', appAccountId: 'app' },
    });
    await expect(keeper.grantAccess('acc-ana')).rejects.toBeInstanceOf(RuleError);
  });
});

describe('RecordSpace.ensure and syncReaders (F7 C1, C2)', () => {
  const AVAILABLE = { status: 'available', mode: 'roles', appAccountId: 'app' } as const;

  it('never writes to a space it did not create: it takes the next free key', async () => {
    const { keeper, confluence } = space();
    // Anyone allowed to create spaces could have taken the key first.
    await confluence.port.createSpace(
      { key: RECORD_SPACE.key, name: 'Not ours', description: '', readerGroupIds: ['g-everyone'] },
      AVAILABLE,
    );
    const ensured = await keeper.ensure(AVAILABLE);
    expect(ensured).toMatchObject({ spaceKey: 'CWRR2', managedAccess: true });
    expect(confluence.spaces.map((s) => s.key)).toEqual(['CWRR', 'CWRR2']);
    expect(confluence.spaces[0]?.readers).toEqual(['g-everyone']);
  });

  it('gives up, saying why, when every key it may use is taken', async () => {
    const { keeper, confluence } = space();
    for (const key of ['CWRR', ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `CWRR${String(n)}`)]) {
      await confluence.port.createSpace(
        { key, name: key, description: '', readerGroupIds: [] },
        AVAILABLE,
      );
    }
    await expect(keeper.ensure(AVAILABLE)).rejects.toBeInstanceOf(RuleError);
  });

  it('adds and removes only the groups it granted, leaving others a Confluence admin added', async () => {
    const { keeper, confluence, state } = space();
    await keeper.grantAccess('acc-ana');
    confluence.spaces[0]?.readers.push('g-added-in-confluence');
    const remapped = createRecordSpace({
      confluence: confluence.port,
      state,
      roleMapping: () =>
        Promise.resolve({
          schemaVersion: 1,
          roles: { compliance: [group('g-compliance')], executive: [group('g-board')] },
        }),
      now: () => NOW,
    });
    await remapped.syncReaders();
    expect(confluence.spaces[0]?.readers).toEqual([
      'g-compliance',
      'g-added-in-confluence',
      'g-board',
    ]);
    await expect(state.space()).resolves.toMatchObject({
      readerGroupIds: ['g-compliance', 'g-board'],
    });
  });

  it('waits for the space before giving it to anyone, and changes nothing when nothing changed', async () => {
    const { keeper, confluence } = space();
    await keeper.syncReaders();
    expect(confluence.spaces).toEqual([]);
    await keeper.grantAccess('acc-ana');
    const before = [...(confluence.spaces[0]?.readers ?? [])];
    await keeper.syncReaders();
    expect(confluence.spaces[0]?.readers).toEqual(before);
  });

  it('leaves the readers of a private space to Confluence', async () => {
    const { keeper, confluence } = space({
      reach: { status: 'available', mode: 'legacy', appAccountId: 'app' },
    });
    await keeper.ensure({ status: 'available', mode: 'legacy', appAccountId: 'app' });
    await keeper.syncReaders();
    expect(confluence.spaces[0]?.readers).toEqual(['g-compliance', 'g-audit']);
  });
});
