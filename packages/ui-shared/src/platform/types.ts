import type { ContractKey } from '@clockwork/shared';

/** What the UI knows about where it is running. */
export interface PlatformContext {
  readonly accountId?: string;
  /** IANA zone of the signed-in user, e.g. `Europe/Dublin`. */
  readonly timezone: string;
  readonly locale: string;
}

/**
 * Everything the UI needs from Forge, behind one interface. Production uses
 * `forgeBridgePlatform`; tests and the preview use `createFakePlatform`, which is
 * what lets the preview render the real surfaces.
 */
export interface Platform {
  getContext(): Promise<PlatformContext>;
  invoke(key: ContractKey, payload: unknown): Promise<unknown>;
  enableTheme(): Promise<void>;
  /**
   * Listens on a Realtime channel scoped to the current issue. Resolves with a
   * function that stops listening; rejects when Realtime is unavailable.
   */
  subscribe(channel: string, onEvent: (payload: unknown) => void): Promise<() => void>;
  /** Epoch milliseconds. Injected so screenshots and tests can freeze time. */
  now(): number;
}
