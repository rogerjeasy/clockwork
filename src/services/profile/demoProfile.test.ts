import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { DEMO_PROFILE } from '../../domain/rules/builtin';
import { ValidationError } from '../../platform/errors';
import { createMemoryProfileStore } from '../../testing/fakes';
import { ensureDemoProfile } from './demoProfile';

// The demo profile as stored before F3, which had no group structure.
const BEFORE_GROUPS: EntityProfile = {
  ...DEMO_PROFILE,
  entities: DEMO_PROFILE.entities.map((entity) => {
    const copy = { ...entity };
    delete copy.parentId;
    return copy;
  }),
};

const STAMP = {
  by: 'acc-admin',
  at: '2026-11-14T02:00:00.000Z',
  sha256: (text: string) => String(text.length).padStart(64, '0'),
};

describe('ensureDemoProfile (design D13)', () => {
  it('loads the demo profile on a site without one', async () => {
    const profiles = createMemoryProfileStore();
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE, STAMP)).resolves.toBe('created');
    await expect(profiles.get()).resolves.toEqual(DEMO_PROFILE);
  });

  it('leaves the demo profile alone when it is already current', async () => {
    const profiles = createMemoryProfileStore(DEMO_PROFILE);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE, STAMP)).resolves.toBe('unchanged');
  });

  it('upgrades a demo profile stored before the group structure existed', async () => {
    const profiles = createMemoryProfileStore(BEFORE_GROUPS);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE, STAMP)).resolves.toBe('upgraded');
    await expect(profiles.get()).resolves.toEqual(DEMO_PROFILE);
  });

  it('never touches a site’s own profile', async () => {
    const own = { ...DEMO_PROFILE, name: 'Contoso group' };
    const profiles = createMemoryProfileStore(own);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE, STAMP)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(profiles.get()).resolves.toEqual(own);
  });

  it('treats a demo profile whose group parents someone changed as the site’s own (F1.1)', async () => {
    const edited = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-digital' ? { ...entity, parentId: 'northwind-payments' } : entity,
      ),
    };
    const profiles = createMemoryProfileStore(edited);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE, STAMP)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(profiles.get()).resolves.toEqual(edited);
  });

  it('accepts an upgrade another request made first', async () => {
    const profiles = createMemoryProfileStore(BEFORE_GROUPS);
    // The first read sees the old profile; by the save, another request has upgraded it.
    let reads = 0;
    const racing = {
      ...profiles,
      current: async () => {
        reads += 1;
        const latest = await profiles.current();
        return reads === 1 || latest === null ? latest : { ...latest, doc: DEMO_PROFILE };
      },
    };
    profiles.conflictNext();
    await expect(ensureDemoProfile(racing, DEMO_PROFILE, STAMP)).resolves.toBe('unchanged');
  });

  it('records who loaded the demo profile, as the first version of the log (F1.1 P5)', async () => {
    const profiles = createMemoryProfileStore();
    await ensureDemoProfile(profiles, DEMO_PROFILE, STAMP);
    expect(profiles.saved).toMatchObject([
      { expectedVersion: 0, by: 'acc-admin', at: STAMP.at, reason: null },
    ]);
  });

  it('refuses when someone else saved another profile meanwhile', async () => {
    const profiles = createMemoryProfileStore();
    profiles.conflictNext();
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE, STAMP)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
