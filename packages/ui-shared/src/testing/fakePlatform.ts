import type { ContractKey, Envelope, OutputOf } from '@clockwork/shared';
import type {
  AutomationListeners,
  ModalRequest,
  Platform,
  PlatformContext,
} from '../platform/types';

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
  /** Called when the surface opens a modal; the test can call `onClose` itself. */
  readonly onOpenModal?: (request: ModalRequest) => void;
  /** Called when a surface running in a modal closes it. */
  readonly onCloseModal?: (payload: unknown) => void;
  /** Realtime channels to publish on in tests; `unavailable` makes subscribing fail. */
  readonly channels?: FakeChannels | 'unavailable';
  /** Called when the surface takes the user to another Jira page. */
  readonly onNavigate?: (path: string) => void;
  /** Called when the surface opens another of the app's pages. */
  readonly onOpenPage?: (moduleKey: string, route?: string) => void;
  /** The subpage route shown, such as `profile`; the page itself when absent. */
  readonly route?: string;
  /** Called when an Automation config form saves its inputs. */
  readonly onSubmitConfig?: (inputs: Readonly<Record<string, unknown>>) => void;
  /** Hands the test the config form's listeners, to play Automation's rule editor. */
  readonly onWatchAutomation?: (listeners: AutomationListeners) => void;
}

/** In-memory Realtime: what a test publishes reaches every subscriber of that channel. */
export interface FakeChannels {
  publish(channel: string, payload: unknown): void;
  subscribe(channel: string, onEvent: (payload: unknown) => void): () => void;
  listeners(channel: string): number;
}

export function createFakeChannels(): FakeChannels {
  const subscribers = new Map<string, Set<(payload: unknown) => void>>();
  const of = (channel: string) => {
    const set = subscribers.get(channel) ?? new Set();
    subscribers.set(channel, set);
    return set;
  };
  return {
    publish(channel, payload) {
      for (const onEvent of of(channel)) onEvent(payload);
    },
    subscribe(channel, onEvent) {
      of(channel).add(onEvent);
      return () => {
        of(channel).delete(onEvent);
      };
    },
    listeners: (channel) => of(channel).size,
  };
}

/** A platform for tests and the preview: canned responses, frozen time, no Forge. */
export function createFakePlatform(options: FakePlatformOptions = {}): Platform {
  const context: PlatformContext = {
    accountId: 'preview-user',
    timezone: 'Europe/Dublin',
    locale: 'en-GB',
    siteUrl: 'https://northwind.atlassian.net',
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
    subscribe(channel, onEvent) {
      if (options.channels === 'unavailable') {
        return Promise.reject(new Error('Realtime is unavailable'));
      }
      return Promise.resolve(options.channels?.subscribe(channel, onEvent) ?? (() => undefined));
    },
    openModal(request) {
      options.onOpenModal?.(request);
      return Promise.resolve();
    },
    closeModal(payload) {
      options.onCloseModal?.(payload);
      return Promise.resolve();
    },
    navigate(path) {
      options.onNavigate?.(path);
      return Promise.resolve();
    },
    openPage(moduleKey, route) {
      options.onOpenPage?.(moduleKey, route);
      return Promise.resolve();
    },
    watchRoute(onRoute) {
      onRoute(options.route ?? '');
      return Promise.resolve(() => undefined);
    },
    submitConfig(inputs) {
      options.onSubmitConfig?.(inputs);
      return Promise.resolve();
    },
    watchAutomation(listeners) {
      options.onWatchAutomation?.(listeners);
      return Promise.resolve(() => undefined);
    },
    now: () => options.now ?? Date.UTC(2026, 10, 14, 6, 44),
  };
}
