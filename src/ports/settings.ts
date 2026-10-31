// Site-wide settings kept as a log (F1.1 P5): every change is one append, the
// latest version is the setting and the earlier ones are its history.

/**
 * The largest document one version may hold, in UTF-8 bytes. Three fit in one
 * Forge SQL answer (4 MiB), which is how the history reads them.
 */
export const MAX_SETTING_BYTES = 1_000_000;

/** One saved version of a setting. Version 0 is a profile from before the log began. */
export interface SettingVersion<T> {
  readonly version: number;
  readonly doc: T;
  /** Who saved it; null for a version 0 profile, whose author was never recorded. */
  readonly by: string | null;
  readonly at: string;
  readonly reason: string | null;
}

export interface SettingWrite<T> {
  readonly doc: T;
  /** The version the writer read; the write lands only if it is still the latest. */
  readonly expectedVersion: number;
  readonly by: string;
  readonly at: string;
  readonly reason: string | null;
  readonly idempotencyKey: string;
  /** A hash of the request without its key, to tell a retry from a reused key. */
  readonly requestHash: string;
}

export type SaveOutcome =
  | { readonly kind: 'saved'; readonly version: number }
  /** The same request was saved before, as this version. */
  | { readonly kind: 'repeat'; readonly version: number }
  /** Someone saved a newer version since `expectedVersion` was read. */
  | { readonly kind: 'conflict' }
  /** The idempotency key was used for another request. */
  | { readonly kind: 'key_reused' };

/** What an idempotency key was already used for. */
export type AppliedKey =
  | { readonly kind: 'applied'; readonly version: number; readonly requestHash: string }
  /** Used for a change to another setting. */
  | { readonly kind: 'elsewhere' };

/** A versioned setting such as the Entity Profile or the role mapping. */
export interface SettingStore<T> {
  current(): Promise<SettingVersion<T> | null>;
  /** The change saved under this key, so a retry answers before any rule runs. */
  applied(idempotencyKey: string): Promise<AppliedKey | null>;
  save(write: SettingWrite<T>): Promise<SaveOutcome>;
  /** The newest versions first, at most `limit`. */
  history(limit: number): Promise<readonly SettingVersion<T>[]>;
}
