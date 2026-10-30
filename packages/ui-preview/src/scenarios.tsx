import type { Envelope, IncidentSummary } from '@clockwork/shared';
import {
  DegradedBanner,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  NoAccess,
  PageShell,
} from '@clockwork/ui-shared';
import type { FakePlatformOptions } from '@clockwork/ui-shared/testing';
import { App as PanelApp } from '@clockwork/ui-panel';
import type { ReactElement } from 'react';
import { SCENARIO_META, type ScenarioId } from './scenarioMeta';

interface ScenarioSetup {
  readonly render: () => ReactElement;
  readonly platform: FakePlatformOptions;
}

const AT = '2026-11-14T04:44:00.000Z';
const summary = (): Envelope<IncidentSummary> => ({
  ok: true,
  data: { issueKey: 'INC-412', awareness: { at: AT, source: 'created' } },
});
const panel = (platform: FakePlatformOptions): ScenarioSetup => ({
  render: () => <PanelApp />,
  platform,
});

const SETUPS: Record<ScenarioId, ScenarioSetup> = {
  'panel-success': panel({ handlers: { 'v1.incident.getSummary': summary } }),
  'panel-offset-zone': panel({
    context: { timezone: 'Asia/Kolkata' },
    handlers: { 'v1.incident.getSummary': summary },
  }),
  'panel-loading': panel({ delayMs: Infinity, handlers: { 'v1.incident.getSummary': summary } }),
  'panel-error': panel({
    handlers: {
      'v1.incident.getSummary': () => ({
        ok: false,
        error: {
          code: 'UPSTREAM_UNAVAILABLE',
          message: 'Jira did not respond as expected. Try again in a moment.',
          retryable: true,
          requestId: '6f1c2a9e-3b7d-4f0a-9c55-0b8e2d71a4c3',
        },
      }),
    },
  }),
  'panel-no-access': panel({
    handlers: {
      'v1.incident.getSummary': () => ({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Not found', retryable: false, requestId: 'r-1' },
      }),
    },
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
