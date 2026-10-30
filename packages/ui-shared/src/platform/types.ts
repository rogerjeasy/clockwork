import type { ContractKey } from '@clockwork/shared';

/** What the UI knows about where it is running. */
export interface PlatformContext {
  readonly accountId?: string;
  /** IANA zone of the signed-in user, e.g. `Europe/Dublin`. */
  readonly timezone: string;
  readonly locale: string;
  /** What the opener passed, when this surface runs inside a Forge modal; validate it. */
  readonly modal?: unknown;
}

/** Forge's named modal sizes: 400, 600, 800 and 968 px wide. */
export type ModalSize = 'small' | 'medium' | 'large' | 'xlarge';

export interface ModalRequest {
  /** Handed to the modal surface as its `modal` context. */
  readonly context: unknown;
  readonly size: ModalSize;
  /** Called once the modal closes, with what it closed with; nothing on a cancel. */
  readonly onClose: (payload: unknown) => void;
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
  /**
   * Opens this surface's own resource in a Forge modal over the whole Jira
   * page, so a dialog is never boxed into a narrow panel.
   */
  openModal(request: ModalRequest): Promise<void>;
  /** Closes the modal this surface runs in, handing `payload` to the opener. */
  closeModal(payload?: unknown): Promise<void>;
  /** Epoch milliseconds. Injected so screenshots and tests can freeze time. */
  now(): number;
}
