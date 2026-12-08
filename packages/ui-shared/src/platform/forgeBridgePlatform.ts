import { events, invoke, Modal, realtime, router, view } from '@forge/bridge';
import type { Platform } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The inputs Automation saved, when it renders this resource as an action's
 * config form (ADR-46). Atlassian documents `extension.data.inputs` but not the
 * module type it reports, so either sign is taken.
 */
function automationOf(extension: Record<string, unknown>, moduleType: unknown) {
  const data = extension['data'];
  const inputs = isRecord(data) ? data['inputs'] : undefined;
  if (isRecord(inputs)) return { inputs };
  return typeof moduleType === 'string' && /action/i.test(moduleType) ? { inputs: {} } : undefined;
}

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
    const moduleType: unknown = context.extension['type'];
    const project: unknown = context.extension['project'];
    const projectKey: unknown =
      typeof project === 'object' && project !== null && 'key' in project ? project.key : undefined;
    const issue: unknown = context.extension['issue'];
    const issueKey: unknown =
      typeof issue === 'object' && issue !== null && 'key' in issue ? issue.key : undefined;
    const automation = automationOf(context.extension, moduleType);
    return {
      ...(context.accountId !== undefined && { accountId: context.accountId }),
      timezone: context.timezone,
      siteUrl: context.siteUrl,
      locale: context.locale,
      ...(context.extension['modal'] !== undefined && { modal: context.extension['modal'] }),
      ...(typeof moduleType === 'string' && { moduleType }),
      ...(typeof projectKey === 'string' && { projectKey }),
      ...(typeof issueKey === 'string' && { issueKey }),
      ...(automation !== undefined && { automation }),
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
  // No resource: the modal loads the opener's own resource, which reads
  // `extension.modal` to know it should render a dialog.
  openModal: ({ context, size, onClose }) =>
    new Modal({ context, size, onClose, closeOnEscape: true }).open(),
  closeModal: (payload) => view.close(payload),
  // Custom UI runs in a sandboxed iframe; the router moves the Jira page itself.
  navigate: (path) => router.navigate(path),
  // Jira appends `path` to the page's URL as it is, so a route needs its leading slash
  // (seen in real Jira: `…/{envId}profile` answered 404).
  openPage: (moduleKey, route) =>
    router.navigate({
      target: 'module',
      moduleKey,
      ...(route !== undefined && { path: route.startsWith('/') ? route : `/${route}` }),
    }),
  // A page with subpages gets its route from the host's URL; the sidebar only
  // changes that URL, so the app follows it through a history it listens to.
  async watchRoute(onRoute) {
    const history = await view.createHistory();
    const routeOf = (pathname: string) => pathname.replace(/^\/+|\/+$/g, '');
    onRoute(routeOf(history.location.pathname));
    return history.listen((location) => {
      onRoute(routeOf(location.pathname));
    });
  },
  submitConfig: (inputs) => view.submit(inputs),
  // The event Automation's rule editor sends a config form when the step is saved
  // (developer.atlassian.com: automation action, "Custom UI configuration form").
  async watchAutomation({ onSubmit }) {
    const subscription = await events.on('AUTOMATION_ACTION_SUBMIT', () => {
      onSubmit();
    });
    return () => {
      subscription.unsubscribe();
    };
  },
  now: () => Date.now(),
};
