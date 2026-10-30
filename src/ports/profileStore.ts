import type { EntityProfile } from '@clockwork/shared/rules';

/** The installation's Entity Profile. */
export interface ProfileStorePort {
  get(): Promise<EntityProfile | null>;
  /** Saves the profile only if none exists; returns false when one already did. */
  createIfMissing(profile: EntityProfile): Promise<boolean>;
}
