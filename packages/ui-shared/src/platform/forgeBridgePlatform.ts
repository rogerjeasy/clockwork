import { invoke, view } from '@forge/bridge';
import type { Platform } from './types';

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
  now: () => Date.now(),
};
