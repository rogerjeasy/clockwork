// Plain data about each scenario, importable from Playwright (Node) without
// loading React components or CSS. scenarios.tsx adds how each one renders.
import { COPY } from '@clockwork/ui-shared/copy';
import {
  CATALOGUE_COPY,
  DRILLS_COPY,
  PAGES_COPY,
  PORTFOLIO_COPY,
  REGIMES_COPY,
  SETTINGS_COPY,
} from '@clockwork/ui-pages/copy';
import {
  AWARENESS_COPY,
  CLASSIFY_COPY,
  DRAFTS_COPY,
  EVIDENCE_TAB_COPY,
  IMPACT_COPY,
  PANEL_COPY,
  TIMELINE_COPY,
} from '@clockwork/ui-panel/copy';

// Boards come from the real engine (BOARDS); each scenario freezes the fake
// clock at the board's own evaluation time, so countdowns are stable.
export const SCENARIO_META = [
  {
    id: 'panel-fresh',
    label: 'Panel · nothing decided yet (backstops running)',
    readyText: 'DORA · Initial notification',
  },
  {
    id: 'panel-awareness',
    label: 'Panel · an earlier sign than awareness (F13)',
    readyText: AWARENESS_COPY.line.review,
  },
  {
    id: 'panel-awareness-fresh-site',
    label: 'Panel · awareness on a fresh site: alerts and the graph not there (F13)',
    readyText: AWARENESS_COPY.line.notOnSite('JSM alerts, Teamwork Graph'),
  },
  {
    id: 'panel-decided',
    label: 'Panel · decided, DORA due soon',
    readyText: 'Next: DORA · Initial notification (CBI) · 54m left',
  },
  {
    id: 'panel-overdue',
    label: 'Panel · DORA overdue, weekend relief',
    readyText: 'Next: DORA · Initial notification (CBI) · Overdue by 46m',
  },
  {
    id: 'panel-international',
    label: 'Panel · UK, Canada, Singapore, India and Australia (ADR-42)',
    // Nothing is decided yet, so the strip leads with the decision and the backstop.
    readyText: 'Backstop if notifiable: MAS · Notification to MAS (MAS) · 30m left',
  },
  {
    id: 'panel-ransom-paid',
    label: 'Panel · ransomware payment report, from the stated payment time',
    readyText: 'AU Ransom · Ransomware payment report',
  },
  {
    id: 'panel-sec',
    label: 'Panel · SEC over Thanksgiving',
    readyText: 'SEC · Form 8-K Item 1.05',
  },
  {
    id: 'panel-offset-zone',
    label: 'Panel · zone without abbreviation (India)',
    readyText: 'Next: DORA · Initial notification (CBI) · 54m left',
  },
  {
    id: 'panel-submitted',
    label: 'Panel · DORA initial filed, intermediate running',
    readyText: 'DORA · Intermediate report',
  },
  {
    id: 'panel-read-only',
    label: 'Panel · responder without a Clockwork role',
    readyText: 'Next: DORA · Initial notification (CBI) · 54m left',
  },
  {
    id: 'panel-missed-downgraded',
    label: 'Panel · deadline missed, then downgraded',
    readyText: PANEL_COPY.title,
  },
  {
    id: 'panel-resolved-open',
    label: 'Panel · closed in Jira with obligations still open',
    readyText: PANEL_COPY.closedWithOpen.title,
  },
  {
    id: 'panel-names-unavailable',
    label: 'Panel · degraded: names unavailable',
    readyText: PANEL_COPY.degraded.peopleTitle,
  },
  {
    id: 'panel-no-regimes',
    label: 'Panel · empty: no regime applies',
    readyText: PANEL_COPY.empty.title,
  },
  { id: 'panel-setup', label: 'Panel · no entity profile yet', readyText: PANEL_COPY.setup.title },
  {
    id: 'classify-demo',
    label: 'Classify · facts needed for DORA and NIS2',
    readyText: CLASSIFY_COPY.verdict.unknown,
  },
  {
    id: 'classify-major',
    label: 'Classify · DORA meets the major-incident criteria',
    readyText: CLASSIFY_COPY.verdict.met('Major ICT-related incident'),
  },
  {
    id: 'classify-decided',
    label: 'Classify · DORA decided major',
    readyText: 'Decided: Major ICT-related incident',
  },
  {
    id: 'classify-read-only',
    label: 'Classify · someone who cannot enter facts or decide',
    readyText: CLASSIFY_COPY.verdict.met('Major ICT-related incident'),
  },
  {
    id: 'classify-proposed',
    label: 'Classify · an AI agent’s fact proposals waiting (ADR-49)',
    readyText: CLASSIFY_COPY.proposal.differs,
  },
  {
    id: 'classify-recurring',
    label: 'Classify · two incidents with one root cause, major together (ADR-54)',
    readyText: CLASSIFY_COPY.recurring.together.met(2, 'Major ICT-related incident'),
  },
  {
    id: 'impact-demo',
    label: 'Impact · INC-412, two critical services',
    readyText: '12 customer organisations in 6 countries, 5 of them EU member states',
  },
  {
    id: 'impact-gaps',
    label: 'Impact · gaps: unknown country and organisation',
    readyText: IMPACT_COPY.gaps.title,
  },
  {
    id: 'impact-not-recorded',
    label: 'Impact · no services recorded yet',
    readyText: IMPACT_COPY.gaps.no_services_recorded,
  },
  {
    id: 'impact-organizations-unavailable',
    label: 'Impact · degraded: Organizations field unreadable',
    readyText: IMPACT_COPY.gaps.organizations_unreadable,
  },
  {
    id: 'impact-read-only',
    label: 'Impact · someone who cannot edit the incident',
    readyText: '12 customer organisations in 6 countries, 5 of them EU member states',
  },
  {
    id: 'impact-empty-admin',
    label: 'Impact · empty catalogue, Jira admin',
    readyText: IMPACT_COPY.empty.catalogueTitle,
  },
  {
    id: 'impact-empty-viewer',
    label: 'Impact · empty catalogue, responder',
    readyText: IMPACT_COPY.empty.catalogueOther,
  },
  // The obligation timeline (spec D6), shown from the `xs` width; narrower, the next deadlines.
  {
    id: 'panel-timeline-single',
    label: 'Panel · timeline of one entity: one lane, no lane label',
    readyText: 'DORA · Initial notification',
  },
  {
    id: 'panel-timeline-ghosts',
    label: 'Panel · timeline of three entities, with the earliest sign’s deadlines',
    // Ticked where the timeline shows; the list's narrower widths have no toggle.
    check: TIMELINE_COPY.ghostToggle,
    readyText: AWARENESS_COPY.line.review,
  },
  {
    id: 'panel-timeline-far',
    label: 'Panel · timeline with undated obligations and deadlines past 30 days',
    readyText: 'HIPAA · Notice to affected individuals',
  },
  { id: 'panel-loading', label: 'Panel · loading', readyText: PANEL_COPY.title },
  { id: 'panel-error', label: 'Panel · an unexpected error', readyText: COPY.error.title },
  { id: 'panel-no-access', label: 'Panel · no access', readyText: COPY.noAccess.title },
  {
    id: 'dialog-decision',
    label: 'Dialog · record a decision',
    readyText: PANEL_COPY.dialog.decision.title,
  },
  {
    id: 'dialog-awareness',
    label: 'Dialog · review awareness against its signs (F13)',
    readyText: AWARENESS_COPY.dialog.title,
  },
  {
    id: 'dialog-extend',
    label: 'Dialog · record an extension',
    readyText: PANEL_COPY.dialog.extend.title,
  },
  {
    id: 'dialog-submit',
    label: 'Dialog · record a submission',
    readyText: PANEL_COPY.dialog.submission.title,
  },
  {
    id: 'dialog-fact',
    label: 'Dialog · enter a checklist fact',
    readyText: CLASSIFY_COPY.dialog.choose,
  },
  {
    id: 'dialog-decision-checklist',
    label: 'Dialog · record the decision the checklist suggests',
    readyText: CLASSIFY_COPY.starts,
  },
  {
    id: 'dialog-decision-event-time',
    label: 'Dialog · a decision that states when the payment was made',
    readyText: 'When the payment was made, or when you became aware it was made on your behalf',
  },
  {
    id: 'dialog-services',
    label: 'Dialog · affected services',
    readyText: IMPACT_COPY.dialog.filter,
  },
  {
    id: 'dialog-track',
    label: 'Dialog · track a contract clause',
    readyText: 'Customer notice · SLA §4.2',
  },
  {
    id: 'drafts-list',
    label: 'Panel · Drafts tab, the incident’s notices',
    readyText: DRAFTS_COPY.choose,
  },
  {
    id: 'drafts-fresh',
    label: 'Panel · DORA initial notification filled from the facts',
    readyText: DRAFTS_COPY.form.notSaved,
  },
  {
    id: 'drafts-saved',
    label: 'Panel · DORA notice version 2, a card number flagged, a fact changed',
    readyText: DRAFTS_COPY.form.changed(1),
  },
  {
    id: 'drafts-proposed',
    label: 'Panel · DORA notice with words an AI agent proposed, one time before awareness',
    readyText: DRAFTS_COPY.proposal.notYet,
  },
  {
    id: 'drafts-ready',
    label: 'Panel · DORA notice complete: export and record submission',
    readyText: DRAFTS_COPY.file.exportsSaved(1),
  },
  {
    id: 'drafts-exported',
    label: 'Panel · DORA notice exported as PDF, a detail masked, characters approximated',
    // Clicked in the browser, so the matrix also runs the real download.
    click: DRAFTS_COPY.file.exportPdf,
    readyText: DRAFTS_COPY.file.approximated,
  },
  {
    id: 'drafts-reviewable',
    label: 'Panel · DORA notice for the Legal Approver to review and approve',
    readyText: DRAFTS_COPY.approval.review,
  },
  {
    id: 'drafts-approved',
    label: 'Panel · DORA notice approved by Legal',
    readyText: 'Legal Approver: approved by Priya Varga',
  },
  {
    id: 'drafts-replaced',
    label: 'Panel · DORA notice changed after approval, awaiting approval again',
    readyText: DRAFTS_COPY.approval.earlier('Priya Varga', 'Legal Approver', 1, 2),
  },
  {
    id: 'drafts-waivable',
    label: 'Panel · demo notice its author may approve with four-eyes waived',
    readyText: DRAFTS_COPY.approval.approveWaived,
  },
  {
    id: 'drafts-waived',
    label: 'Panel · demo notice approved by its author, four-eyes waived',
    readyText: DRAFTS_COPY.approval.waivedSuffix.slice(2),
  },
  {
    id: 'dialog-draft-approve-waived',
    label: 'Dialog · approve the demo’s own text with four-eyes waived',
    readyText: DRAFTS_COPY.approve.waivedNote,
  },
  {
    id: 'dialog-draft-approve',
    label: 'Dialog · review and approve a notice',
    readyText: DRAFTS_COPY.approve.attest,
  },
  {
    id: 'panel-submitted-unapproved',
    label: 'Panel · DORA initial filed without Legal approval, with the reason',
    click: 'waiting or closed',
    readyText: 'Filed without the approval of Legal Approver',
  },
  {
    id: 'drafts-requested',
    label: 'Panel · approval requested from the Legal Approver',
    readyText: 'Approval requested by Tomasz Nowak',
  },
  {
    id: 'drafts-withdrawn',
    label: 'Panel · an approval withdrawn with its reason',
    readyText: 'Priya Varga withdrew approval of version 1',
  },
  {
    id: 'evidence-timeline',
    label: 'Panel · Evidence tab, INC-412 from awareness to filing',
    readyText: 'Submitted: DORA · Initial notification, Northwind Payments Ltd',
  },
  {
    id: 'evidence-demo',
    label: 'Panel · Evidence tab of a Northwind demo incident',
    readyText: EVIDENCE_TAB_COPY.demo.body,
  },
  {
    id: 'evidence-expanded',
    label: 'Panel · Evidence tab, an event expanded to its details and recorded data',
    click: EVIDENCE_TAB_COPY.showDetails,
    readyText: EVIDENCE_TAB_COPY.recordedData,
  },
  {
    id: 'evidence-verified',
    label: 'Panel · Evidence tab, the chain verified',
    click: EVIDENCE_TAB_COPY.verify.button,
    readyText: 'Chain verified: all 9 hashes recomputed and matched',
  },
  {
    id: 'evidence-broken',
    label: 'Panel · Evidence tab, a stored event altered: the chain is broken',
    click: EVIDENCE_TAB_COPY.verify.button,
    readyText: EVIDENCE_TAB_COPY.verify.brokenTitle,
  },
  {
    id: 'evidence-pack',
    label: 'Panel · Evidence tab, the evidence pack exported',
    // Clicked in the browser, so the matrix also runs the real download.
    click: EVIDENCE_TAB_COPY.pack.button,
    readyText: 'downloaded, with 7 files',
  },
  {
    id: 'evidence-replay',
    label: 'Panel · Evidence tab, the supervisor replay of the clocks',
    click: EVIDENCE_TAB_COPY.replay.open,
    readyText: 'Event 9 of 9',
  },
  {
    id: 'evidence-record',
    label: 'Panel · Evidence tab, the Confluence record up to date',
    readyText: EVIDENCE_TAB_COPY.record.update,
  },
  {
    id: 'evidence-record-not-connected',
    label: 'Panel · Evidence tab, Confluence not connected',
    readyText: EVIDENCE_TAB_COPY.record.notConnectedTitle,
  },
  {
    id: 'evidence-names-unavailable',
    label: 'Panel · Evidence tab, degraded: names unavailable',
    readyText: EVIDENCE_TAB_COPY.degraded.peopleTitle,
  },
  {
    id: 'evidence-empty',
    label: 'Panel · Evidence tab, empty: nothing recorded yet',
    readyText: EVIDENCE_TAB_COPY.empty.title,
  },
  {
    id: 'dialog-draft-withdraw',
    label: 'Dialog · withdraw your approval',
    readyText: DRAFTS_COPY.withdraw.reason,
  },
  {
    id: 'dialog-submit-draft',
    label: 'Dialog · record the submission of a saved notice',
    readyText: DRAFTS_COPY.file.filedVersion(1),
  },
  {
    id: 'dialog-draft-field',
    label: 'Dialog · write a notice field',
    readyText: DRAFTS_COPY.dialog.lookAt,
  },
  {
    id: 'dialog-draft-choice',
    label: 'Dialog · pick a notice field’s choices',
    readyText: DRAFTS_COPY.dialog.choices,
  },
  {
    id: 'dialog-draft-compare',
    label: 'Dialog · compare notice versions',
    readyText: 'Other relevant information',
  },
  {
    id: 'wall-demo',
    label: 'Global page · Obligations wall across four incidents',
    readyText: 'Needs attention (4)',
  },
  {
    id: 'wall-degraded',
    label: 'Global page · names unavailable and the 200-incident cap reached',
    readyText: PAGES_COPY.truncated.title,
  },
  {
    id: 'wall-approval',
    label: 'Global page · notices awaiting approval',
    clickTab: 'Awaiting approval',
    readyText: 'Awaiting approval: Legal Approver · version 2',
  },
  {
    id: 'wall-empty',
    label: 'Global page · nothing open',
    readyText: PAGES_COPY.wall.empty.attention.title,
  },
  {
    id: 'wall-not-configured',
    label: 'Global page · no entity profile',
    readyText: PAGES_COPY.notConfigured.title,
  },
  {
    id: 'project-demo',
    label: 'Project page · incidents in INC',
    readyText: 'DORA: Major ICT-related incident',
  },
  {
    id: 'project-not-ready',
    label: 'Project page · no incident issue type, no catalogue',
    readyText: PAGES_COPY.readiness.items.issue_types.missing,
  },
  {
    id: 'panel-drill',
    label: 'Panel · a drill at 60×, on its virtual clock',
    readyText: COPY.drill.banner('DORA payments outage'),
  },
  {
    id: 'wall-drills',
    label: 'Global page · the wall showing drills only',
    click: PAGES_COPY.filters.drills,
    readyText: 'INC-900',
  },
  {
    id: 'drills-list',
    label: 'Drills · one running, one ended',
    readyText: 'INC-901',
  },
  {
    id: 'drills-report',
    label: 'Drills · the report of an ended drill',
    click: DRILLS_COPY.report.openLabel('INC-900'),
    readyText: DRILLS_COPY.report.pdf,
  },
  {
    id: 'drills-empty',
    label: 'Drills · none yet',
    readyText: DRILLS_COPY.past.empty.title,
  },
  {
    id: 'drills-no-access',
    label: 'Drills · read by someone who cannot start one',
    readyText: DRILLS_COPY.start.noAccess.title,
  },
  {
    id: 'drills-names-unavailable',
    label: 'Drills · degraded: names unavailable',
    readyText: DRILLS_COPY.namesUnavailable.title,
  },
  {
    id: 'drills-not-configured',
    label: 'Drills · no entity profile',
    readyText: DRILLS_COPY.notConfigured.title,
  },
  { id: 'drills-loading', label: 'Drills · loading', readyText: DRILLS_COPY.title },
  { id: 'drills-error', label: 'Drills · an unexpected error', readyText: COPY.error.title },
  {
    id: 'admin-setup-preparing',
    label: 'Admin page · seconds after install, storage still being prepared',
    readyText: COPY.retrying,
  },
  {
    id: 'admin-setup-fresh',
    label: 'Admin page · setup of a fresh site',
    readyText: SETTINGS_COPY.setup.profile.missing,
  },
  {
    id: 'admin-global-setup',
    label: 'Global page · Apps › Clockwork › Setup for a Jira admin',
    readyText: SETTINGS_COPY.setup.profile.missing,
  },
  {
    id: 'admin-global-no-access',
    label: 'Global page · Setup for someone who is not a Jira admin',
    readyText: SETTINGS_COPY.admin.noAccess,
  },
  {
    id: 'admin-setup-demo',
    label: 'Admin page · setup with the demo loaded',
    readyText: SETTINGS_COPY.setup.profile.ready(3, ['DORA', 'GDPR', 'UK GDPR', 'NIS2', 'SEC']),
  },
  {
    id: 'admin-record-ready',
    label: 'Admin page · the Confluence record space, no group yet, project roles flagged',
    readyText: SETTINGS_COPY.setup.record.projectRoles,
  },
  {
    id: 'admin-record-not-connected',
    label: 'Admin page · Confluence not connected',
    readyText: SETTINGS_COPY.setup.record.notConnected,
  },
  {
    id: 'admin-site-no-project',
    label: 'Admin page · no incident project yet, create one',
    readyText: SETTINGS_COPY.setup.site.none,
  },
  {
    id: 'admin-site-unavailable',
    label: 'Admin page · Jira would not list its projects',
    readyText: SETTINGS_COPY.setup.site.unavailable,
  },
  {
    id: 'admin-demo-none',
    label: 'Admin page · the Northwind demo, not loaded',
    readyText: SETTINGS_COPY.setup.demo.start,
  },
  {
    id: 'admin-demo-own-profile',
    label: 'Admin page · the Northwind demo, kept out by the site’s own entity profile',
    readyText: SETTINGS_COPY.setup.demo.ownData.profile,
  },
  {
    id: 'admin-demo-running',
    label: 'Admin page · the Northwind demo loading, step by step',
    readyText: SETTINGS_COPY.setup.demo.status.running,
  },
  {
    id: 'admin-demo-done',
    label: 'Admin page · the Northwind demo loaded, its incidents linked',
    readyText: SETTINGS_COPY.setup.demo.status.done,
  },
  {
    id: 'admin-demo-remove',
    label: 'Admin page · removing the demo, confirmed in a Forge modal',
    readyText: SETTINGS_COPY.setup.demo.keptHeading,
  },
  {
    id: 'admin-demo-attention',
    label: 'Admin page · the demo loaded with steps that need a person',
    readyText: SETTINGS_COPY.setup.demo.notes.no_service_desk,
  },
  {
    id: 'admin-demo-failed',
    label: 'Admin page · the demo stopped at a step, to resume',
    readyText: SETTINGS_COPY.setup.demo.status.failed,
  },
  {
    id: 'admin-demo-removed',
    label: 'Admin page · the demo removed, the profile kept',
    readyText: SETTINGS_COPY.setup.demo.profileKept,
  },
  {
    // The "admin-" prefix runs it at 280 px too: the rule editor's step panel is narrow.
    id: 'admin-automation-config',
    label: 'Jira Automation · the brief action’s config form (ADR-46)',
    readyText: SETTINGS_COPY.setup.automationConfig.intro,
  },
  {
    id: 'admin-roles',
    label: 'Admin page · roles held by project administrators',
    clickTab: SETTINGS_COPY.admin.tabs.roles,
    readyText: SETTINGS_COPY.roles.projectAdmins,
  },
  {
    id: 'admin-roles-mapped',
    label: 'Admin page · roles mapped, one group gone from Jira',
    clickTab: SETTINGS_COPY.admin.tabs.roles,
    readyText: SETTINGS_COPY.roles.gone,
  },
  {
    id: 'admin-roles-edit',
    label: 'Admin page · mapping Legal Approver',
    clickTab: SETTINGS_COPY.admin.tabs.roles,
    click: SETTINGS_COPY.roles.editLabel('Legal Approver'),
    readyText: SETTINGS_COPY.roles.picker.label('Legal Approver'),
  },
  {
    id: 'profile-demo',
    label: 'Entity profile · the Northwind group',
    readyText: 'DORA: Central Bank of Ireland (CBI)',
  },
  {
    id: 'profile-empty',
    label: 'Entity profile · none yet, for a Jira admin',
    readyText: SETTINGS_COPY.profile.empty.title,
  },
  {
    id: 'profile-incomplete',
    label: 'Entity profile · a regulator still to name',
    readyText: SETTINGS_COPY.profile.card.missingRegulator('NIS2'),
  },
  {
    id: 'profile-read-only',
    label: 'Entity profile · read by a responder',
    readyText: SETTINGS_COPY.profile.readOnly,
  },
  {
    id: 'profile-edit',
    label: 'Entity profile · editing an entity',
    click: SETTINGS_COPY.profile.editLabel('Northwind Payments Ltd'),
    readyText: SETTINGS_COPY.profile.form.titleEdit('Northwind Payments Ltd'),
  },
  {
    id: 'profile-review',
    label: 'Entity profile · reviewing a change that removes recorded obligations',
    click: [
      SETTINGS_COPY.profile.editLabel('Northwind Payments Ltd'),
      SETTINGS_COPY.profile.form.review,
    ],
    readyText: SETTINGS_COPY.profile.review.reason,
  },
  {
    id: 'profile-history',
    label: 'Entity profile · change history',
    click: SETTINGS_COPY.profile.history,
    readyText: SETTINGS_COPY.profile.historyList.legacy,
  },
  {
    id: 'catalogue-demo',
    label: 'Services and customers · the Northwind catalogue',
    readyText: 'auth-gateway',
  },
  {
    id: 'catalogue-read-only',
    label: 'Services and customers · read by a responder',
    readyText: CATALOGUE_COPY.readOnly,
  },
  {
    id: 'catalogue-empty',
    label: 'Services and customers · nothing described yet',
    clickTab: CATALOGUE_COPY.tabs.contracts(0),
    readyText: CATALOGUE_COPY.empties.contracts,
  },
  {
    id: 'catalogue-edit-service',
    label: 'Services and customers · editing a service',
    click: CATALOGUE_COPY.editLabel('card-vault'),
    readyText: CATALOGUE_COPY.form.titleEdit('card-vault'),
  },
  {
    id: 'catalogue-edit-cancelled',
    label: 'Services and customers · the list after a form closes',
    click: [CATALOGUE_COPY.editLabel('card-vault'), CATALOGUE_COPY.form.cancel],
    readyText: 'merchant-portal',
  },
  {
    id: 'catalogue-add-customer',
    label: 'Services and customers · adding a customer',
    clickTab: CATALOGUE_COPY.tabs.customers(12),
    click: CATALOGUE_COPY.add.customer,
    readyText: CATALOGUE_COPY.form.titleAdd.customer,
  },
  {
    id: 'catalogue-remove-customer',
    label: 'Services and customers · a customer with a contract cannot go',
    clickTab: CATALOGUE_COPY.tabs.customers(12),
    click: [CATALOGUE_COPY.editLabel('Acme Ltd'), CATALOGUE_COPY.form.remove.customer],
    readyText: CATALOGUE_COPY.form.customerHasContracts(1),
  },
  {
    id: 'catalogue-history',
    label: 'Services and customers · change history',
    click: CATALOGUE_COPY.history,
    readyText: CATALOGUE_COPY.historyList.legacy,
  },
  {
    id: 'regimes-list',
    label: 'Regime library · every regime and what it does here',
    readyText: 'Applies to Northwind Payments Ltd',
  },
  {
    id: 'regimes-none',
    label: 'Regime library · no entity profile yet',
    readyText: REGIMES_COPY.here.noProfile,
  },
  {
    id: 'regimes-dora',
    label: 'Regime library · DORA in plain words',
    click: REGIMES_COPY.openLabel('DORA'),
    readyText: REGIMES_COPY.clock.backstop,
  },
  {
    id: 'regimes-json',
    label: 'Regime library · the GDPR rule document',
    click: [REGIMES_COPY.openLabel('GDPR'), REGIMES_COPY.showJson],
    readyText: REGIMES_COPY.jsonHelp('2026.10'),
  },
  // US regimes (ADR-41).
  {
    id: 'regimes-us',
    label: 'Regime library · with the US regimes, CIRCIA awaiting its rule',
    readyText: COPY.regime.pending,
  },
  {
    id: 'regimes-hipaa',
    label: 'Regime library · HIPAA: notices by role, the annual log from the year end',
    click: REGIMES_COPY.openLabel('HIPAA'),
    readyText: 'Only for an entity where: Sector is any of: HIPAA business associate',
  },
  {
    id: 'regimes-payment',
    label: 'Regime library · NYDFS extortion payment, counted from the time stated',
    click: REGIMES_COPY.openLabel('NYDFS ransom'),
    readyText: REGIMES_COPY.eventTime('When the extortion payment was made'),
  },
  {
    id: 'regimes-pending',
    label: 'Regime library · CIRCIA awaiting its final rule',
    click: REGIMES_COPY.openLabel('CIRCIA'),
    readyText: REGIMES_COPY.noNotices,
  },
  {
    id: 'panel-us',
    label: 'Panel · NYDFS, an extortion payment and HIPAA (New York)',
    readyText: 'NYDFS ransom · Notice of extortion payment',
  },
  {
    id: 'dialog-decision-payment',
    label: 'Dialog · record an extortion payment and when it was made',
    readyText: 'When the extortion payment was made',
  },
  {
    id: 'dialog-pause-hipaa',
    label: 'Dialog · pause HIPAA notices for a law-enforcement statement',
    readyText: 'Law-enforcement statement',
  },
  {
    id: 'regimes-upcoming',
    label: 'Regime library · a regime not yet in force',
    click: REGIMES_COPY.openLabel('FCA/PRA'),
    readyText: REGIMES_COPY.noNotices,
  },
  {
    id: 'regimes-ransomware',
    label: 'Regime library · a clock from a time the decision states',
    click: REGIMES_COPY.openLabel('AU Ransom'),
    readyText: '72 hours from the time stated in the decision',
  },
  {
    id: 'portfolio-demo',
    label: 'Portfolio · the last 90 days across four incidents',
    readyText: PORTFOLIO_COPY.drills(1),
  },
  {
    id: 'portfolio-drill-down',
    label: 'Portfolio · the incidents behind a figure',
    click: PORTFOLIO_COPY.show(2),
    readyText: PORTFOLIO_COPY.showAll,
  },
  {
    id: 'portfolio-projects',
    label: 'Portfolio · an Auditor on one project, past the incident cap',
    readyText: PORTFOLIO_COPY.truncated.title,
  },
  {
    id: 'portfolio-quiet',
    label: 'Portfolio · nothing notifiable in the period',
    readyText: PORTFOLIO_COPY.regimes.none,
  },
  {
    id: 'portfolio-empty',
    label: 'Portfolio · no incidents in the period',
    readyText: PORTFOLIO_COPY.empty.title,
  },
  {
    id: 'portfolio-not-configured',
    label: 'Portfolio · no entity profile',
    readyText: PORTFOLIO_COPY.notConfigured.title,
  },
  {
    id: 'portfolio-no-access',
    label: 'Portfolio · a responder with no reporting role',
    readyText: PORTFOLIO_COPY.noAccess,
  },
  {
    id: 'states-gallery',
    label: 'Shared states · every state component',
    readyText: 'Teamwork Graph is unavailable',
  },
] as const;

export type ScenarioId = (typeof SCENARIO_META)[number]['id'];
