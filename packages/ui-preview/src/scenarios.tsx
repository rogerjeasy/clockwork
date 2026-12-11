import type {
  AwarenessView,
  Board,
  ClassifyView,
  DraftsView,
  DrillsView,
  EvidenceView,
  ImpactView,
  InputOf,
  OutputOf,
  PanelDialog,
  PortfolioView,
  RecurringView,
  WallView,
} from '@clockwork/shared';
import {
  DegradedBanner,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  NoAccess,
  PageShell,
} from '@clockwork/ui-shared';
import {
  awarenessFor,
  FRESH_SITE_SOURCES,
  boardClock,
  BOARDS,
  CLASSIFY,
  DRAFTS,
  DRILLS,
  EVIDENCE,
  IMPACTS,
  SEED,
  SETTINGS,
  PORTFOLIO,
  RECURRING,
  WALLS,
  type FakeHandlers,
  type FakePlatformOptions,
} from '@clockwork/ui-shared/testing';
import { App as PagesApp } from '@clockwork/ui-pages';
import { App as PanelApp, type PanelTab } from '@clockwork/ui-panel';
import type { ReactElement } from 'react';
import { SCENARIO_META, type ScenarioId } from './scenarioMeta';

interface ScenarioSetup {
  readonly render: () => ReactElement;
  readonly platform: FakePlatformOptions;
  /** The panel tab it opens on; Clocks unless said. */
  readonly tab?: PanelTab;
  /** The notice the Drafts tab opens on; the list unless said. */
  readonly draftsOpen?: string;
}

const panel = (board: Board, platform: FakePlatformOptions = {}): ScenarioSetup => ({
  render: () => <PanelApp />,
  platform: {
    now: boardClock(board),
    ...platform,
    // Every panel reads its awareness (F13); a scenario may override it.
    handlers: {
      'v1.clocks.getBoard': () => ({ ok: true, data: board }),
      'v1.awareness.get': () => ({ ok: true, data: awarenessFor(board, 'consistent') }),
      ...platform.handlers,
    },
  },
});

const failing = (code: 'INTERNAL' | 'NOT_FOUND', message: string): ScenarioSetup => ({
  render: () => <PanelApp />,
  platform: {
    handlers: {
      'v1.clocks.getBoard': () => ({
        ok: false,
        error: {
          code,
          message,
          retryable: code === 'INTERNAL',
          requestId: '6f1c2a9e-3b7d-4f0a-9c55-0b8e2d71a4c3',
        },
      }),
    },
  },
});

const ok =
  <T,>(data: T) =>
  () => ({ ok: true as const, data });

/** A settings page (F1.1): the admin page, or one of the global page's subpages. */
const settings = (
  where: 'jira:adminPage' | 'profile' | 'catalogue' | 'regimes' | 'setup',
  handlers: FakeHandlers,
): ScenarioSetup => ({
  render: () => <PagesApp />,
  platform: {
    now: Date.UTC(2026, 10, 14, 4, 50),
    context: {
      moduleType: where === 'jira:adminPage' ? where : 'jira:globalPage',
      accountId: 'acc-ana',
      timezone: 'Europe/Dublin',
    },
    ...(where !== 'jira:adminPage' && { route: where }),
    handlers,
  },
});

/** The Setup page with the Northwind demo's job as it stands (F12). */
const demo = (
  job: OutputOf<'v1.seed.get'>,
  setup: OutputOf<'v2.setup.get'> = SEED.setup.project,
): ScenarioSetup =>
  settings('jira:adminPage', { 'v2.setup.get': ok(setup), 'v1.seed.get': ok(job) });

/** The Setup page's resource as Forge loads it into a modal, confirming the demo's removal. */
const removeDemo = (job: OutputOf<'v1.seed.get'>): ScenarioSetup => ({
  render: () => <PagesApp />,
  platform: {
    now: Date.UTC(2026, 10, 14, 4, 50),
    context: {
      moduleType: 'jira:adminPage',
      accountId: 'acc-ana',
      timezone: 'Europe/Dublin',
      modal: { v: 1, dialog: { kind: 'removeDemo' }, seed: job },
    },
    handlers: { 'v1.seed.remove': ok({ ...job, status: 'removing' }) },
  },
});

/** The pages resource as Jira Automation renders it: the brief action's config form (ADR-46). */
const automationConfig: ScenarioSetup = {
  render: () => <PagesApp />,
  platform: {
    context: { moduleType: 'action', accountId: 'acc-ana', automation: { inputs: {} } },
  },
};

/** The Regime Library, answering each regime by its id. */
const regimeLibrary = (list = SETTINGS.regimes.list): ScenarioSetup =>
  settings('regimes', {
    'v1.regimes.list': ok(list),
    'v2.regimes.get': (payload: unknown) => {
      const { id } = payload as { id: string };
      const details: Record<string, typeof SETTINGS.regimes.dora> = {
        'eu-dora': SETTINGS.regimes.dora,
        'eu-gdpr': SETTINGS.regimes.gdpr,
        'us-sec-8k': SETTINGS.regimes.sec,
        'uk-fca-pra': SETTINGS.regimes.fca,
        'au-soci': SETTINGS.regimes.soci,
        'au-ransomware': SETTINGS.regimes.ransomware,
        // US regimes (ADR-41).
        'us-nydfs-500': SETTINGS.regimes.nydfs,
        'us-nydfs-500-17c': SETTINGS.regimes.nydfsPayment,
        'us-hipaa': SETTINGS.regimes.hipaa,
        'us-circia': SETTINGS.regimes.circia,
      };
      return { ok: true, data: details[id] ?? SETTINGS.regimes.dora };
    },
  });

/** A full page: the global page's wall, or the INC project page. */
const page = (
  view: WallView,
  moduleType: 'jira:globalPage' | 'jira:projectPage',
): ScenarioSetup => ({
  render: () => <PagesApp />,
  platform: {
    now: Date.parse(view.generatedAt),
    context: {
      moduleType,
      accountId: 'acc-daniel',
      ...(view.project && { projectKey: view.project.key }),
    },
    handlers: { 'v1.wall.get': () => ({ ok: true, data: view }) },
  },
});

/** The global page's Drills subpage (F10). */
const drills = (view: DrillsView, platform: FakePlatformOptions = {}): ScenarioSetup => ({
  render: () => <PagesApp />,
  platform: {
    now: Date.parse(view.generatedAt),
    route: 'drills',
    context: { moduleType: 'jira:globalPage', accountId: 'acc-maya', timezone: 'Europe/Dublin' },
    handlers: {
      'v1.drills.list': ok(view),
      // A PDF the browser really downloads; its text is beside the point here.
      'v1.drills.exportReport': ok({
        filename: 'drill-report-INC-900.pdf',
        mediaType: 'application/pdf' as const,
        base64: btoa('%PDF-1.7\n%%EOF\n'),
      }),
    },
    ...platform,
  },
});
/** The Portfolio page (F11) for an Executive in Dublin, answering with a view or an error. */
const portfolio = (answer: PortfolioView | 'PERMISSION'): ScenarioSetup => ({
  render: () => <PagesApp />,
  platform: {
    now: Date.UTC(2026, 10, 14, 10, 0),
    context: { moduleType: 'jira:globalPage', accountId: 'acc-ana', timezone: 'Europe/Dublin' },
    route: 'portfolio',
    handlers: {
      'v1.portfolio.get': () =>
        answer === 'PERMISSION'
          ? {
              ok: false,
              error: {
                code: 'PERMISSION',
                message: 'You do not have access to this.',
                retryable: false,
                requestId: '6f1c2a9e-3b7d-4f0a-9c55-0b8e2d71a4c3',
              },
            }
          : { ok: true, data: answer },
    },
  },
});

/** The panel on its Impact tab, over the decided Northwind board. */
const impact = (view: ImpactView): ScenarioSetup => ({
  ...panel(BOARDS.decided, {
    handlers: {
      'v1.clocks.getBoard': () => ({ ok: true, data: BOARDS.decided }),
      'v1.impact.get': () => ({ ok: true, data: view }),
    },
  }),
  tab: 'impact',
});

/** The panel on its Classify tab, over the fresh Northwind board. */
const classify = (
  view: ClassifyView,
  recurring: RecurringView = RECURRING.noRootCause,
): ScenarioSetup => ({
  ...panel(BOARDS.fresh, {
    handlers: {
      'v1.clocks.getBoard': () => ({ ok: true, data: BOARDS.fresh }),
      'v1.classify.get': () => ({ ok: true, data: view }),
      'v1.classify.recurring': () => ({ ok: true, data: recurring }),
    },
  }),
  tab: 'classify',
});

/** The panel on its Drafts tab, the list or one notice opened. */
const draftsTab = (selected: DraftsView | null, board: Board = BOARDS.fresh): ScenarioSetup => ({
  ...panel(board, {
    handlers: {
      'v1.clocks.getBoard': () => ({ ok: true, data: board }),
      // A PDF the browser really downloads; its text is beside the point here.
      'v1.drafts.export': () => ({
        ok: true,
        data: {
          filename: 'INC-412-eu-dora-initial-v1.pdf',
          mediaType: 'application/pdf',
          base64: btoa('%PDF-1.7\n%%EOF\n'),
          masked: 1,
          approximated: true,
        },
      }),
      'v1.drafts.get': (payload) => ({
        ok: true,
        data:
          (payload as InputOf<'v1.drafts.get'>).obligationKey === null || selected === null
            ? DRAFTS.list
            : selected,
      }),
    },
  }),
  tab: 'drafts',
  ...(selected?.selected && {
    draftsOpen: `${board.issueKey}|${selected.selected.obligationKey}`,
  }),
});

/** The panel on its Evidence tab: the record, its check and its pack (F7.1). */
const evidenceTab = (
  view: EvidenceView,
  check: OutputOf<'v1.evidence.verify'> = EVIDENCE.verified,
): ScenarioSetup => ({
  ...panel(BOARDS.submitted, {
    handlers: {
      'v1.clocks.getBoard': () => ({ ok: true, data: BOARDS.submitted }),
      'v1.evidence.get': () => ({ ok: true, data: view }),
      'v1.evidence.verify': () => ({ ok: true, data: check }),
      'v1.evidence.replay': () => ({ ok: true, data: EVIDENCE.replay }),
      // A ZIP the browser really downloads: the empty archive's end record.
      'v1.evidence.exportPack': () => ({
        ok: true,
        data: {
          filename: 'INC-412-evidence-20261114T0610Z.zip',
          mediaType: 'application/zip',
          base64: btoa(`PK\u0005\u0006${'\u0000'.repeat(18)}`),
          files: 7,
        },
      }),
    },
  }),
  tab: 'evidence',
});

/** The panel's resource as Forge loads it into a modal, showing one dialog. */
const dialog = (
  board: Board,
  request: PanelDialog,
  views: {
    impact?: ImpactView;
    classify?: ClassifyView;
    drafts?: DraftsView;
    awareness?: AwarenessView;
  } = {},
  handlers: FakePlatformOptions['handlers'] = {},
): ScenarioSetup => ({
  render: () => <PanelApp />,
  platform: {
    now: boardClock(board),
    context: { modal: { v: 1, dialog: request, board, ...views } },
    handlers,
  },
});

const DORA_INITIAL = 'northwind-payments:eu-dora:initial';

const SETUPS: Record<ScenarioId, ScenarioSetup> = {
  'panel-fresh': panel(BOARDS.fresh),
  'panel-awareness': panel(BOARDS.fresh, {
    handlers: { 'v1.awareness.get': ok(awarenessFor(BOARDS.fresh)) },
  }),
  // A judge's fresh site: JSM alerts and the Teamwork Graph are not there, which is no fault.
  'panel-awareness-fresh-site': panel(BOARDS.fresh, {
    handlers: {
      'v1.awareness.get': ok({
        ...awarenessFor(BOARDS.fresh, 'consistent'),
        sources: FRESH_SITE_SOURCES,
      }),
    },
  }),
  'panel-decided': panel(BOARDS.decided),
  'panel-overdue': panel(BOARDS.overdue),
  'panel-sec': panel(BOARDS.sec, { context: { timezone: 'America/New_York' } }),
  'panel-offset-zone': panel(BOARDS.decided, { context: { timezone: 'Asia/Kolkata' } }),
  'panel-read-only': panel(BOARDS.readOnly),
  'panel-submitted': panel(BOARDS.submitted),
  'panel-missed-downgraded': panel(BOARDS.missedThenDowngraded),
  'panel-names-unavailable': panel(BOARDS.namesUnavailable),
  'panel-resolved-open': panel(BOARDS.resolvedOpen),
  'panel-no-regimes': panel(BOARDS.noRegimes),
  'panel-international': panel(BOARDS.international),
  'panel-ransom-paid': panel(BOARDS.ransomPaid),
  'panel-setup': panel(BOARDS.missingProfile),
  'panel-timeline-single': panel({
    ...BOARDS.decided,
    entities: BOARDS.decided.entities.filter((entity) => entity.id === 'northwind-payments'),
    obligations: BOARDS.decided.obligations.filter(
      (obligation) => obligation.entityId === 'northwind-payments',
    ),
  }),
  'panel-timeline-ghosts': panel(BOARDS.decided, {
    handlers: { 'v1.awareness.get': ok(awarenessFor(BOARDS.decided)) },
  }),
  'panel-timeline-far': panel(BOARDS.us, { context: { timezone: 'America/New_York' } }),
  'panel-loading': panel(BOARDS.fresh, { delayMs: Infinity }),
  'impact-demo': impact(IMPACTS.demo),
  'impact-gaps': impact(IMPACTS.gaps),
  'impact-not-recorded': impact(IMPACTS.nothingRecorded),
  'impact-organizations-unavailable': impact(IMPACTS.organizationsUnavailable),
  'impact-read-only': impact(IMPACTS.readOnly),
  'impact-empty-admin': impact(IMPACTS.emptyCatalogueAdmin),
  'impact-empty-viewer': impact(IMPACTS.emptyCatalogueViewer),
  'classify-demo': classify(CLASSIFY.demo),
  'classify-major': classify(CLASSIFY.major),
  'classify-decided': classify(CLASSIFY.decided),
  'classify-read-only': classify(CLASSIFY.readOnly),
  'classify-proposed': classify(CLASSIFY.proposed),
  'classify-recurring': classify(CLASSIFY.demo, RECURRING.assessed),
  'dialog-fact': dialog(
    BOARDS.fresh,
    { kind: 'fact', path: 'incident.reputationalImpact', entityId: 'northwind-payments' },
    { classify: CLASSIFY.demo },
  ),
  'dialog-decision-checklist': dialog(
    BOARDS.fresh,
    {
      kind: 'decision',
      regimeId: 'eu-dora',
      outcome: 'major',
      factsHash: CLASSIFY.major.factsHash,
    },
    { classify: CLASSIFY.major },
  ),
  'dialog-decision-event-time': dialog(BOARDS.international, {
    kind: 'decision',
    regimeId: 'au-ransomware',
    outcome: 'payment_made',
  }),
  'drafts-list': draftsTab(null),
  'drafts-fresh': draftsTab(DRAFTS.fresh),
  'drafts-saved': draftsTab(DRAFTS.saved),
  'drafts-proposed': draftsTab(DRAFTS.proposed),
  'drafts-ready': draftsTab(DRAFTS.ready, BOARDS.decided),
  'drafts-exported': draftsTab(DRAFTS.ready, BOARDS.decided),
  'drafts-reviewable': draftsTab(DRAFTS.reviewable, BOARDS.decided),
  'drafts-approved': draftsTab(DRAFTS.approved, BOARDS.decided),
  'drafts-replaced': draftsTab(DRAFTS.replaced, BOARDS.decided),
  'drafts-waivable': draftsTab(DRAFTS.waivable, BOARDS.decided),
  'drafts-waived': draftsTab(DRAFTS.waived, BOARDS.decided),
  'dialog-draft-approve-waived': dialog(
    BOARDS.decided,
    { kind: 'draftApprove', obligationKey: DORA_INITIAL, waiveFourEyes: true },
    { drafts: DRAFTS.waivable },
  ),
  'dialog-draft-approve': dialog(
    BOARDS.decided,
    { kind: 'draftApprove', obligationKey: DORA_INITIAL },
    { drafts: DRAFTS.replaced },
    {
      'v1.drafts.compare': () => ({
        ok: true,
        data: {
          changes: [
            {
              fieldId: '2.10',
              label: 'Other relevant information',
              before: null,
              after: 'Recovery completed at 05:05 CET.',
            },
          ],
        },
      }),
    },
  ),
  'panel-submitted-unapproved': panel(BOARDS.submittedUnapproved),
  'drafts-requested': draftsTab(DRAFTS.requested, BOARDS.decided),
  'drafts-withdrawn': draftsTab(DRAFTS.withdrawn, BOARDS.decided),
  'evidence-timeline': evidenceTab(EVIDENCE.full),
  'evidence-expanded': evidenceTab(EVIDENCE.full),
  'evidence-verified': evidenceTab(EVIDENCE.full),
  'evidence-broken': evidenceTab(EVIDENCE.full, EVIDENCE.broken),
  'evidence-pack': evidenceTab(EVIDENCE.full),
  'evidence-replay': evidenceTab(EVIDENCE.full),
  'evidence-demo': evidenceTab({
    ...EVIDENCE.full,
    demo: { requestedBy: 'acc-ana', at: EVIDENCE.full.generatedAt },
  }),
  'evidence-record': evidenceTab({
    ...EVIDENCE.full,
    record: {
      status: 'ready',
      url: 'https://northwind.atlassian.net/wiki/spaces/CWRR/pages/131073',
      syncedAt: '2026-11-14T06:05:00.000Z',
    },
  }),
  'evidence-record-not-connected': evidenceTab({
    ...EVIDENCE.full,
    record: { status: 'not_connected', url: null, syncedAt: null },
  }),
  'evidence-names-unavailable': evidenceTab(EVIDENCE.namesUnavailable),
  'evidence-empty': evidenceTab(EVIDENCE.empty),
  'dialog-draft-withdraw': dialog(
    BOARDS.decided,
    { kind: 'draftWithdraw', obligationKey: DORA_INITIAL, role: 'legal' },
    { drafts: DRAFTS.approved },
  ),
  'dialog-submit-draft': dialog(BOARDS.decided, {
    kind: 'submit',
    obligationKey: DORA_INITIAL,
    draft: { version: 1, contentHash: DRAFTS.ready.selected?.version?.contentHash ?? '' },
    unapproved: ['legal'],
  }),
  'dialog-draft-field': dialog(
    BOARDS.fresh,
    { kind: 'draftField', obligationKey: DORA_INITIAL, fieldId: '2.4' },
    { drafts: DRAFTS.fresh },
  ),
  'dialog-draft-choice': dialog(
    BOARDS.fresh,
    { kind: 'draftField', obligationKey: DORA_INITIAL, fieldId: '2.5' },
    { drafts: DRAFTS.fresh },
  ),
  'dialog-draft-compare': dialog(
    BOARDS.fresh,
    { kind: 'draftCompare', obligationKey: DORA_INITIAL },
    { drafts: DRAFTS.saved },
    {
      'v1.drafts.compare': () => ({
        ok: true,
        data: {
          changes: [
            {
              fieldId: '2.10',
              label: 'Other relevant information',
              before: null,
              after: 'A customer reported a declined card.',
            },
          ],
        },
      }),
    },
  ),
  'admin-setup-fresh': settings('jira:adminPage', { 'v2.setup.get': ok(SETTINGS.setup.fresh) }),
  // Seconds after install: Forge SQL is still being prepared, and the page waits it out.
  'admin-setup-preparing': settings('jira:adminPage', {
    'v2.setup.get': () => ({
      ok: false,
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message:
          'Clockwork is finishing its setup on this site. This takes about a minute after it is installed.',
        retryable: true,
        requestId: '6f1c2a9e-3b7d-4f0a-9c55-0b8e2d71a4c3',
      },
    }),
  }),
  'admin-setup-demo': settings('jira:adminPage', { 'v2.setup.get': ok(SETTINGS.setup.demo) }),
  // Apps › Clockwork › Setup: the same Setup, as the global page's subpage (F1.1 P1).
  'admin-global-setup': settings('setup', { 'v2.setup.get': ok(SETTINGS.setup.fresh) }),
  'admin-global-no-access': settings('setup', {
    'v2.setup.get': () => ({
      ok: false,
      error: {
        code: 'PERMISSION',
        message: 'You do not have permission to do this.',
        retryable: false,
        requestId: '0b6c1f4e-7d2a-4e8b-9a31-5c2d8e7f6a10',
      },
    }),
  }),
  'admin-record-ready': settings('jira:adminPage', {
    'v2.setup.get': ok({
      ...SETTINGS.setup.demo,
      record: {
        status: 'ready',
        space: {
          key: 'CWRR',
          url: 'https://northwind.atlassian.net/wiki/spaces/CWRR',
          managedAccess: true,
          readerGroups: 0,
        },
        projectRolesOnly: true,
      },
    }),
  }),
  'admin-record-not-connected': settings('jira:adminPage', {
    'v2.setup.get': ok({
      ...SETTINGS.setup.demo,
      record: { status: 'not_connected', space: null, projectRolesOnly: false },
    }),
  }),
  'admin-site-no-project': demo(SEED.none, SEED.setup.noProject),
  'admin-site-unavailable': demo(SEED.none, SEED.setup.unavailable),
  'admin-demo-none': demo(SEED.none),
  'admin-demo-own-profile': demo(SEED.ownProfile),
  'admin-demo-running': demo(SEED.running),
  'admin-demo-done': demo(SEED.done),
  'admin-demo-remove': removeDemo(SEED.done),
  'admin-demo-attention': demo(SEED.attention),
  'admin-demo-failed': demo(SEED.failed),
  'admin-demo-removed': demo(SEED.removed),
  'admin-automation-config': automationConfig,
  'admin-roles': settings('jira:adminPage', {
    'v2.setup.get': ok(SETTINGS.setup.demo),
    'v2.roles.get': ok(SETTINGS.roles.bootstrap),
  }),
  'admin-roles-mapped': settings('jira:adminPage', {
    'v2.setup.get': ok(SETTINGS.setup.mapped),
    'v2.roles.get': ok(SETTINGS.roles.stale),
  }),
  'admin-roles-edit': settings('jira:adminPage', {
    'v2.setup.get': ok(SETTINGS.setup.mapped),
    'v2.roles.get': ok(SETTINGS.roles.mapped),
    'v1.roles.searchPrincipals': ok(SETTINGS.principals),
  }),
  'profile-demo': settings('profile', { 'v2.profile.get': ok(SETTINGS.profile.demo) }),
  'profile-empty': settings('profile', { 'v2.profile.get': ok(SETTINGS.profile.none) }),
  'profile-incomplete': settings('profile', {
    'v2.profile.get': ok(SETTINGS.profile.incomplete),
  }),
  'profile-read-only': settings('profile', { 'v2.profile.get': ok(SETTINGS.profile.readOnly) }),
  'profile-edit': settings('profile', { 'v2.profile.get': ok(SETTINGS.profile.demo) }),
  'profile-review': settings('profile', {
    'v2.profile.get': ok(SETTINGS.profile.demo),
    'v2.profile.review': ok(SETTINGS.review.removesRecorded),
  }),
  'profile-history': settings('profile', {
    'v2.profile.get': ok(SETTINGS.profile.saved),
    'v2.profile.history': ok(SETTINGS.history),
  }),
  'catalogue-demo': settings('catalogue', { 'v1.catalogue.get': ok(SETTINGS.catalogue.demo) }),
  'catalogue-read-only': settings('catalogue', {
    'v1.catalogue.get': ok(SETTINGS.catalogue.readOnly),
  }),
  'catalogue-empty': settings('catalogue', { 'v1.catalogue.get': ok(SETTINGS.catalogue.none) }),
  'catalogue-edit-service': settings('catalogue', {
    'v1.catalogue.get': ok(SETTINGS.catalogue.demo),
  }),
  'catalogue-edit-cancelled': settings('catalogue', {
    'v1.catalogue.get': ok(SETTINGS.catalogue.demo),
  }),
  'catalogue-add-customer': settings('catalogue', {
    'v1.catalogue.get': ok(SETTINGS.catalogue.demo),
    'v1.catalogue.organizations': ok(SETTINGS.catalogue.organizations),
  }),
  'catalogue-remove-customer': settings('catalogue', {
    'v1.catalogue.get': ok(SETTINGS.catalogue.demo),
    'v1.catalogue.organizations': ok(SETTINGS.catalogue.organizations),
  }),
  'catalogue-history': settings('catalogue', {
    'v1.catalogue.get': ok(SETTINGS.catalogue.changed),
    'v1.catalogue.history': ok(SETTINGS.catalogue.history),
  }),
  'regimes-list': regimeLibrary(),
  'regimes-dora': regimeLibrary(),
  'regimes-json': regimeLibrary(),
  'regimes-upcoming': regimeLibrary(),
  'regimes-ransomware': regimeLibrary(),
  'regimes-none': settings('regimes', { 'v1.regimes.list': ok(SETTINGS.regimes.none) }),
  'portfolio-demo': portfolio(PORTFOLIO.demo),
  'portfolio-drill-down': portfolio(PORTFOLIO.demo),
  'portfolio-projects': portfolio({ ...PORTFOLIO.projects, truncated: true }),
  'portfolio-quiet': portfolio(PORTFOLIO.quiet),
  'portfolio-empty': portfolio(PORTFOLIO.empty),
  'portfolio-not-configured': portfolio(PORTFOLIO.noProfile),
  'portfolio-no-access': portfolio('PERMISSION'),
  // US regimes (ADR-41).
  'regimes-us': regimeLibrary(SETTINGS.regimes.us),
  'regimes-hipaa': regimeLibrary(SETTINGS.regimes.us),
  'regimes-payment': regimeLibrary(SETTINGS.regimes.us),
  'regimes-pending': regimeLibrary(SETTINGS.regimes.us),
  'panel-us': panel(BOARDS.usPayment, { context: { timezone: 'America/New_York' } }),
  'dialog-decision-payment': dialog(BOARDS.us, {
    kind: 'decision',
    regimeId: 'us-nydfs-500-17c',
    outcome: 'payment_made',
  }),
  'dialog-pause-hipaa': dialog(BOARDS.usPayment, {
    kind: 'pause',
    obligationKey: 'northwind-holdings:us-hipaa:individuals',
  }),
  'wall-demo': page(WALLS.demo, 'jira:globalPage'),
  'wall-degraded': page({ ...WALLS.namesUnavailable, truncated: true }, 'jira:globalPage'),
  'wall-approval': page(WALLS.demo, 'jira:globalPage'),
  'wall-empty': page(WALLS.empty, 'jira:globalPage'),
  'wall-not-configured': page(WALLS.noProfile, 'jira:globalPage'),
  'project-demo': page(WALLS.project, 'jira:projectPage'),
  'project-not-ready': page(WALLS.projectNotReady, 'jira:projectPage'),
  'panel-drill': panel(BOARDS.drill),
  'wall-drills': page(WALLS.withDrill, 'jira:globalPage'),
  'drills-list': drills(DRILLS.list),
  'drills-report': drills(DRILLS.list),
  'drills-empty': drills(DRILLS.empty),
  'drills-no-access': drills(DRILLS.noAccess),
  'drills-names-unavailable': drills({ ...DRILLS.list, people: [] }),
  'drills-not-configured': drills(DRILLS.noProfile),
  'drills-loading': drills(DRILLS.list, { delayMs: Infinity }),
  'drills-error': drills(DRILLS.list, {
    handlers: {
      'v1.drills.list': () => ({
        ok: false,
        error: {
          code: 'INTERNAL',
          message: 'Something went wrong in Clockwork. Try again.',
          retryable: true,
          requestId: '6f1c2a9e-3b7d-4f0a-9c55-0b8e2d71a4c3',
        },
      }),
    },
  }),
  'dialog-services': dialog(BOARDS.decided, { kind: 'services' }, { impact: IMPACTS.demo }),
  'dialog-track': dialog(BOARDS.decided, {
    kind: 'manual',
    prefill: {
      label: 'Customer notice · SLA §4.2',
      counterpart: 'Grachten Fietsen BV',
      dueAt: '2026-11-15T01:12:00.000Z',
      contractId: 'grachten-sla',
    },
  }),
  // An upstream outage is waited out first (useQuery); an internal error shows at once.
  'panel-error': failing('INTERNAL', 'Something went wrong in Clockwork. Try again.'),
  'panel-no-access': failing('NOT_FOUND', 'Not found'),
  'dialog-decision': dialog(BOARDS.fresh, { kind: 'decision' }),
  'dialog-submit': dialog(BOARDS.decided, {
    kind: 'submit',
    obligationKey: 'northwind-payments:eu-dora:initial',
  }),
  'dialog-awareness': dialog(
    BOARDS.fresh,
    { kind: 'awareness' },
    { awareness: awarenessFor(BOARDS.fresh) },
  ),
  'dialog-extend': dialog(BOARDS.sec, {
    kind: 'extend',
    obligationKey: 'northwind-holdings:us-sec-8k:item_1_05',
  }),
  'states-gallery': {
    render: () => (
      <PageShell title="Shared states" density="comfortable">
        <LoadingSkeleton lines={3} />
        <EmptyState
          title="No obligations match these filters"
          description="Clear a filter or widen the date range."
        />
        <DegradedBanner
          title="Teamwork Graph is unavailable"
          body="Impact uses Jira data only for now. Clocks continue."
        />
        <ErrorState
          error={{
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Jira did not respond as expected.',
            retryable: true,
            requestId: 'req-42',
          }}
          onRetry={() => undefined}
        />
        <NoAccess />
      </PageShell>
    ),
    platform: {},
  },
};

export const SCENARIOS = SCENARIO_META.map((meta) => ({ ...meta, ...SETUPS[meta.id] }));

export function findScenario(id: string | null) {
  return SCENARIOS.find((s) => s.id === id);
}
