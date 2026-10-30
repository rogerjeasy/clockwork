import type { EntityProfile } from '@clockwork/shared/rules';

/** The installation's Entity Profile. */
export interface ProfileStorePort {
  get(): Promise<EntityProfile | null>;
  /** When the profile was set up: thresholds crossed before then are not chased. */
  activatedAt(): Promise<string | null>;
  /** Saves the profile only if none exists; returns false when one already did. */
  createIfMissing(profile: EntityProfile): Promise<boolean>;
  /**
   * Replaces the profile only if it is still `expected`, keeping the set-up
   * time; false when it changed since it was read.
   */
  replace(expected: EntityProfile, next: EntityProfile): Promise<boolean>;
}
