import type { EntityProfile } from '@clockwork/shared/rules';
import type { SettingStore } from './settings';

/** The installation's Entity Profile, kept as a log of versions (F1.1 P5). */
export interface ProfileStorePort extends SettingStore<EntityProfile> {
  get(): Promise<EntityProfile | null>;
  /**
   * When the profile was first set up: thresholds crossed before then are not
   * chased. Editing the profile never moves it.
   */
  activatedAt(): Promise<string | null>;
}
