import type { ContractKey } from '@clockwork/shared';

/** What the UI knows about where it is running. */
export interface PlatformContext {
  readonly accountId?: string;
  /** IANA zone of the signed-in user, e.g. `Europe/Dublin`. */
  readonly timezone: string;
  readonly locale: string;
  /** What the opener passed, when this surface runs inside a Forge modal; validate it. */
  readonly modal?: unknown;
  /** The Forge module rendering this surface, such as `jira:projectPage`. */
  readonly moduleType?: string;
  /** The issue the module is rendered on, when it has one. */
  readonly issueKey?: string;
  /** The project the module is rendered in, when it has one. */
  readonly projectKey?: string;
  /** The Jira site, e.g. `https://example.atlassian.net`, for links that open in a new tab. */
  readonly siteUrl?: string;
  /**
   * Set when Jira Automation renders this surface as an action's config form
   * (ADR-46): the inputs the rule saved last, empty for a new rule step.
   */
  readonly automation?: { readonly inputs: Readonly<Record<string, unknown>> };
}

/** What Automation's rule editor tells an action's config form (ADR-46). */
export interface AutomationListeners {
  /** The rule's author saved the step: submit the form's inputs now. */
  readonly onSubmit: () => void;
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
  /** Takes the user to a Jira page in this tab, such as `/browse/INC-1`. */
  navigate(path: string): Promise<void>;
  /**
   * Takes the user to another of this app's pages: a module by its manifest
   * key, at one of its subpages' routes, such as the global page's `profile`.
   */
  openPage(moduleKey: string, route?: string): Promise<void>;
  /**
   * The subpage route this surface shows (`profile` for `/…/profile`; empty
   * for the page itself), now and each time Jira's sidebar changes it.
   * Resolves with a function that stops listening.
   */
  watchRoute(onRoute: (route: string) => void): Promise<() => void>;
  /** Saves an Automation action's inputs from its config form (ADR-46). */
  submitConfig(inputs: Readonly<Record<string, unknown>>): Promise<void>;
  /**
   * Listens to Automation's rule editor while the config form is open.
   * Resolves with a function that stops listening.
   */
  watchAutomation(listeners: AutomationListeners): Promise<() => void>;
  /** Epoch milliseconds. Injected so screenshots and tests can freeze time. */
  now(): number;
}
