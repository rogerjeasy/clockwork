import type { ContractKey, Envelope, OutputOf } from '@clockwork/shared';
import type { Platform, PlatformContext } from '../platform/types';

export type FakeHandlers = {
  [K in ContractKey]?: (payload: unknown) => Envelope<OutputOf<K>> | Promise<Envelope<OutputOf<K>>>;
};

export interface FakePlatformOptions {
  readonly context?: Partial<PlatformContext>;
  readonly handlers?: FakeHandlers;
  /** Fixed epoch ms, so relative times and screenshots are stable. */
  readonly now?: number;
  /** Resolves calls after this many ms; `Infinity` keeps them loading forever. */
  readonly delayMs?: number;
  readonly enableTheme?: () => Promise<void>;
}

/** A platform for tests and the preview: canned responses, frozen time, no Forge. */
export function createFakePlatform(options: FakePlatformOptions = {}): Platform {
  const context: PlatformContext = {
    accountId: 'preview-user',
    timezone: 'Europe/Dublin',
    locale: 'en-GB',
    ...options.context,
  };
  return {
    getContext: () => Promise.resolve(context),
    async invoke(key, payload) {
      const handler = options.handlers?.[key];
      if (handler === undefined) throw new Error(`No fake handler for ${key}`);
      if (options.delayMs === Infinity) return new Promise<never>(() => undefined);
      if (options.delayMs !== undefined)
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      return handler(payload);
    },
    enableTheme: options.enableTheme ?? (() => Promise.resolve()),
    now: () => options.now ?? Date.UTC(2026, 10, 14, 6, 44),
  };
}
