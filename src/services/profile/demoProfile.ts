import type { EntityProfile } from '@clockwork/shared/rules';
import { canonicalJson } from '../../domain/evidence/chain';
import { ValidationError } from '../../platform/errors';
import type { ProfileStorePort } from '../../ports/profileStore';

const OWN_PROFILE = 'This site already has its own entity profile.';

// Fields added to the demo profile after it first shipped. A stored demo
// profile that differs only in them is still the demo, and is brought up to
// date; none of them moves a clock.
function withoutLaterFields(profile: EntityProfile): string {
  return canonicalJson({
    ...profile,
    entities: profile.entities.map((entity) => {
      const copy = { ...entity };
      delete copy.parentId;
      return copy;
    }),
  });
}

/** Whether a stored profile is the demo profile, possibly an older copy of it (D13). */
export function isDemoProfile(profile: EntityProfile, demo: EntityProfile): boolean {
  return withoutLaterFields(profile) === withoutLaterFields(demo);
}

/**
 * Makes the demo profile this site's profile (design D7, D13): loads it where
 * there is none, upgrades an older copy of it in place, and refuses to touch
 * a site's own profile, which may anchor live obligations.
 */
export async function ensureDemoProfile(
  profiles: ProfileStorePort,
  demo: EntityProfile,
): Promise<'created' | 'upgraded' | 'unchanged'> {
  if (await profiles.createIfMissing(demo)) return 'created';
  const current = await profiles.get();
  if (current === null || !isDemoProfile(current, demo)) throw new ValidationError(OWN_PROFILE);
  if (canonicalJson(current) === canonicalJson(demo)) return 'unchanged';
  if (await profiles.replace(current, demo)) return 'upgraded';
  // Another request changed it first; it is fine only if that made it current.
  const now = await profiles.get();
  if (now !== null && canonicalJson(now) === canonicalJson(demo)) return 'unchanged';
  throw new ValidationError(OWN_PROFILE);
}
