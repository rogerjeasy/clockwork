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

describe('ensureDemoProfile (design D13)', () => {
  it('loads the demo profile on a site without one', async () => {
    const profiles = createMemoryProfileStore();
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE)).resolves.toBe('created');
    await expect(profiles.get()).resolves.toEqual(DEMO_PROFILE);
  });

  it('leaves the demo profile alone when it is already current', async () => {
    const profiles = createMemoryProfileStore(DEMO_PROFILE);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE)).resolves.toBe('unchanged');
  });

  it('upgrades a demo profile stored before the group structure existed', async () => {
    const profiles = createMemoryProfileStore(BEFORE_GROUPS);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE)).resolves.toBe('upgraded');
    await expect(profiles.get()).resolves.toEqual(DEMO_PROFILE);
  });

  it('never touches a site’s own profile', async () => {
    const own = { ...DEMO_PROFILE, name: 'Contoso group' };
    const profiles = createMemoryProfileStore(own);
    await expect(ensureDemoProfile(profiles, DEMO_PROFILE)).rejects.toBeInstanceOf(ValidationError);
    await expect(profiles.get()).resolves.toEqual(own);
  });

  it('accepts an upgrade another request made first', async () => {
    const profiles = createMemoryProfileStore(BEFORE_GROUPS);
    const racing = {
      ...profiles,
      replace: () => Promise.resolve(false),
      get: () => Promise.resolve(DEMO_PROFILE),
    };
    // The first read sees the old profile; by the replace, another request has upgraded it.
    let reads = 0;
    racing.get = () => Promise.resolve((reads += 1) === 1 ? BEFORE_GROUPS : DEMO_PROFILE);
    await expect(ensureDemoProfile(racing, DEMO_PROFILE)).resolves.toBe('unchanged');
  });
});
