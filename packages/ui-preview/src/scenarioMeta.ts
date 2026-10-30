// Plain data about each scenario, importable from Playwright (Node) without
// loading React components or CSS. scenarios.tsx adds how each one renders.
import { COPY } from '@clockwork/ui-shared/copy';
import { PANEL_COPY } from '@clockwork/ui-panel/copy';

// Boards come from the real engine (BOARDS); each scenario freezes the fake
// clock at the board's own evaluation time, so countdowns are stable.
export const SCENARIO_META = [
  {
    id: 'panel-fresh',
    label: 'Panel · nothing decided yet (backstops running)',
    readyText: 'DORA · Initial notification',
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
  { id: 'panel-loading', label: 'Panel · loading', readyText: PANEL_COPY.title },
  { id: 'panel-error', label: 'Panel · Jira unavailable', readyText: COPY.error.title },
  { id: 'panel-no-access', label: 'Panel · no access', readyText: COPY.noAccess.title },
  {
    id: 'dialog-decision',
    label: 'Dialog · record a decision',
    readyText: PANEL_COPY.dialog.decision.title,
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
    id: 'states-gallery',
    label: 'Shared states · every state component',
    readyText: 'Teamwork Graph is unavailable',
  },
] as const;

export type ScenarioId = (typeof SCENARIO_META)[number]['id'];
