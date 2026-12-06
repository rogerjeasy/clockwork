import type { EntityProfile } from '@clockwork/shared/rules';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { ValidationError } from '../../platform/errors';
import type { ProfileStorePort } from '../../ports/profileStore';

const OWN_PROFILE = 'This site already has its own entity profile.';

// Entity fields added to the demo profile after it first shipped, oldest first:
// the group structure (F3), then the reporting details (6 Dec 2026). A stored
// demo profile that lacks a generation and every later one is an older copy of
// the demo, and is brought up to date; one that has them with other values was
// edited (F1.1), so it is the site's own.
type EntityKey = keyof EntityProfile['entities'][number];
const LATER_FIELDS: readonly (readonly EntityKey[])[] = [
  ['parentId'],
  ['lei', 'reportingCurrency', 'contacts'],
];

function without(profile: EntityProfile, fields: readonly EntityKey[]): string {
  return canonicalJson({
    ...profile,
    entities: profile.entities.map((entity) =>
      Object.fromEntries(
        Object.entries(entity).filter(([key]) => !fields.includes(key as EntityKey)),
      ),
    ),
  });
}

/** Whether a stored profile is the demo profile, possibly an older copy of it (D13). */
export function isDemoProfile(profile: EntityProfile, demo: EntityProfile): boolean {
  const stored = canonicalJson(profile);
  return (
    stored === canonicalJson(demo) ||
    LATER_FIELDS.some((_, since) => stored === without(demo, LATER_FIELDS.slice(since).flat()))
  );
}

/** Who loads the demo and when, recorded with the version it saves (F1.1 P5). */
export interface DemoStamp {
  readonly by: string;
  readonly at: string;
  readonly sha256: Hasher;
}

/**
 * Makes the demo profile this site's profile (design D7, D13): loads it where
 * there is none, upgrades an older copy of it in place, and refuses to touch
 * a site's own profile, which may anchor live obligations.
 */
export async function ensureDemoProfile(
  profiles: ProfileStorePort,
  demo: EntityProfile,
  stamp: DemoStamp,
): Promise<'created' | 'upgraded' | 'unchanged'> {
  const current = await profiles.current();
  if (current !== null && !isDemoProfile(current.doc, demo)) throw new ValidationError(OWN_PROFILE);
  if (current !== null && canonicalJson(current.doc) === canonicalJson(demo)) return 'unchanged';
  // A site without a profile is at version 0, as one from before the log began.
  const expectedVersion = current?.version ?? 0;
  // One key per version: two people loading the demo at once write it once.
  const outcome = await profiles.save({
    doc: demo,
    expectedVersion,
    by: stamp.by,
    at: stamp.at,
    reason: null,
    idempotencyKey: `demo-profile-${String(expectedVersion + 1)}`,
    requestHash: stamp.sha256(canonicalJson({ demo, expectedVersion })),
  });
  if (outcome.kind === 'saved') return current === null ? 'created' : 'upgraded';
  // Another request changed it first; it is fine only if that made it current.
  const now = await profiles.current();
  if (now !== null && canonicalJson(now.doc) === canonicalJson(demo)) return 'unchanged';
  throw new ValidationError(OWN_PROFILE);
}
