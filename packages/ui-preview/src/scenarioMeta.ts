// Plain data about each scenario, importable from Playwright (Node) without
// loading React components or CSS. scenarios.tsx adds how each one renders.
import { COPY } from '@clockwork/ui-shared/copy';
import { PANEL_COPY } from '@clockwork/ui-panel/copy';

export const SCENARIO_META = [
  // The fake platform's default zone is Europe/Dublin; in November that is GMT.
  {
    id: 'panel-success',
    label: 'Panel · awareness and empty state',
    readyText: '2026-11-14 04:44 GMT (04:44 UTC)',
  },
  {
    id: 'panel-offset-zone',
    label: 'Panel · zone without abbreviation (India)',
    readyText: '2026-11-14 10:14 UTC+05:30 (04:44 UTC)',
  },
  { id: 'panel-loading', label: 'Panel · loading', readyText: PANEL_COPY.title },
  { id: 'panel-error', label: 'Panel · Jira unavailable', readyText: COPY.error.title },
  { id: 'panel-no-access', label: 'Panel · no access', readyText: COPY.noAccess.title },
  {
    id: 'states-gallery',
    label: 'Shared states · every state component',
    readyText: 'Teamwork Graph is unavailable',
  },
] as const;

export type ScenarioId = (typeof SCENARIO_META)[number]['id'];
