import { invoke, realtime, view } from '@forge/bridge';
import type { Platform } from './types';

// Realtime may deliver the payload as the JSON text it was published as.
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** The production platform. This is the only module that imports @forge/bridge. */
export const forgeBridgePlatform: Platform = {
  async getContext() {
    const context = await view.getContext();
    return {
      ...(context.accountId !== undefined && { accountId: context.accountId }),
      timezone: context.timezone,
      locale: context.locale,
    };
  },
  invoke: (key, payload) => invoke(key, payload as Record<string, unknown>),
  // Applies the host's light/dark theme and keeps it in sync, so tokens match Jira.
  enableTheme: () => view.theme.enable(),
  async subscribe(channel, onEvent) {
    // Scoped by default to this module and issue, matching the backend's publish.
    const subscription = await realtime.subscribe(channel, (payload) => {
      onEvent(typeof payload === 'string' ? parseJson(payload) : payload);
    });
    return () => {
      void subscription.unsubscribe();
    };
  },
  now: () => Date.now(),
};
