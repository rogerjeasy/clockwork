import { CLOCKWORK_LABELS, type Role } from '@clockwork/shared';
import type { DecisionKind } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import type { RecordChange } from '../domain/evidence/changes';
import type { Submission } from '../domain/obligations/records';
import type { IncidentHistoryPort, TrackedIncident } from '../ports/jira';
import { createMemoryIncidentStore, type MemoryIncidentStore } from './fakes';

// A quarter of Northwind incidents for the portfolio's tests and UI fixtures
// (F11): one decided and filed on time from the demo seed, one filed late
// without approval, one never decided, one found not notifiable, a drill.

export const PORTFOLIO_NOW = '2026-11-14T10:00:00.000Z';
const PAYMENTS = 'northwind-payments';
const DIGITAL = 'northwind-digital';
const DORA_INITIAL = `${PAYMENTS}:eu-dora:initial`;
const NIS2_WARNING = `${DIGITAL}:eu-nis2:early_warning`;

const KIND: Record<string, DecisionKind> = {
  'eu-dora': 'classification',
  'eu-nis2': 'classification',
  'eu-gdpr': 'data_risk',
  'uk-gdpr': 'data_risk',
  'us-sec-8k': 'materiality',
};

export const tracked = (
  id: string,
  key: string,
  summary: string,
  createdAt: string,
  labels: readonly string[] = [],
  project = { key: 'INC', name: 'Incidents' },
): TrackedIncident => ({
  id,
  key,
  summary,
  projectKey: project.key,
  projectName: project.name,
  createdAt,
  assignee: null,
  labels,
});

const decision = (regimeId: string, outcome: string, entityIds: string[], at: string) =>
  ({
    kind: 'decision',
    rationale: 'Assessed on the incident bridge.',
    decision: {
      id: `${regimeId}-${at}`,
      regimeId,
      entityIds,
      kind: KIND[regimeId] ?? 'classification',
      outcome,
      decidedAt: at,
      decidedBy: 'acc-tomasz',
    },
  }) satisfies RecordChange;

const saved = (obligationKey: string, report: string, at: string): RecordChange => ({
  kind: 'draft',
  draft: {
    id: `${obligationKey}-v1`,
    obligationKey,
    version: 1,
    template: { id: obligationKey.split(':')[1] ?? 'eu-dora', version: '2026.10', report },
    fields: {},
    contentHash: 'b'.repeat(64),
    savedBy: 'acc-tomasz',
    savedAt: at,
  },
});

const requested = (obligationKey: string, at: string): RecordChange => ({
  kind: 'approval_requested',
  request: {
    id: `request-${obligationKey}`,
    obligationKey,
    version: 1,
    roles: ['legal'],
    mentioned: ['acc-priya'],
    by: 'acc-tomasz',
    at,
  },
});

const approved = (obligationKey: string, role: Role, at: string): RecordChange => ({
  kind: 'draft_approved',
  approval: {
    id: `approval-${obligationKey}`,
    obligationKey,
    version: 1,
    contentHash: 'b'.repeat(64),
    role,
    by: 'acc-priya',
    at,
    comment: null,
  },
});

const filed = (
  obligationKey: string,
  submittedAt: string,
  unapproved?: Submission['unapproved'],
): RecordChange => ({
  kind: 'submission',
  submission: {
    id: `submission-${obligationKey}`,
    obligationKey,
    submittedAt,
    recordedAt: submittedAt,
    recordedBy: 'acc-tomasz',
    channel: 'portal',
    reference: null,
    draft: { version: 1, contentHash: 'b'.repeat(64) },
    ...(unapproved && { unapproved }),
  },
});

export const CHECKOUT = tracked(
  '10412',
  'INC-412',
  'Card payments failing at checkout',
  '2026-11-14T01:12:00.000Z',
  [CLOCKWORK_LABELS.demo],
);
export const LOGIN = tracked(
  '10398',
  'INC-398',
  'EU login latency above 5 s',
  '2026-11-11T08:30:00.000Z',
);
export const DECLINES = tracked(
  '10301',
  'INC-301',
  'Intermittent card declines',
  '2026-10-20T10:00:00.000Z',
);
export const BATCH = tracked(
  '10288',
  'INC-288',
  'Settlement batch delayed by two hours',
  '2026-09-02T07:00:00.000Z',
);
export const DRILL = tracked(
  '10430',
  'INC-430',
  'Tabletop: ransomware at the Irish entity',
  '2026-11-12T09:00:00.000Z',
  [CLOCKWORK_LABELS.drill],
);
/** Created before the default 90 days: outside the default report. */
export const OLD = tracked('10120', 'INC-120', 'Card scheme outage', '2026-07-01T12:00:00.000Z');

export const PORTFOLIO_INCIDENTS = [CHECKOUT, DRILL, LOGIN, DECLINES, BATCH, OLD] as const;

const NOT_NOTIFIABLE = (on: string, hour: string): RecordChange[] => [
  decision('eu-nis2', 'not_significant', [DIGITAL], `${on}T${hour}:40:00.000Z`),
  decision('eu-gdpr', 'unlikely_risk', [PAYMENTS, DIGITAL], `${on}T${hour}:45:00.000Z`),
  decision('us-sec-8k', 'not_material', ['northwind-holdings'], `${on}T${hour}:50:00.000Z`),
  decision('uk-gdpr', 'unlikely_risk', [PAYMENTS], `${on}T${hour}:55:00.000Z`),
];

/** Each incident's evidence, in the order it was recorded. */
export const PORTFOLIO_RECORDS: Readonly<Record<string, readonly RecordChange[]>> = {
  [CHECKOUT.id]: [
    decision('eu-dora', 'major', [PAYMENTS], '2026-11-14T01:44:00.000Z'),
    decision('eu-nis2', 'significant', [DIGITAL], '2026-11-14T01:50:00.000Z'),
    decision('eu-gdpr', 'risk', [PAYMENTS, DIGITAL], '2026-11-14T01:55:00.000Z'),
    decision('us-sec-8k', 'not_material', ['northwind-holdings'], '2026-11-14T02:10:00.000Z'),
    saved(DORA_INITIAL, 'initial', '2026-11-14T03:50:00.000Z'),
    requested(DORA_INITIAL, '2026-11-14T04:00:00.000Z'),
    approved(DORA_INITIAL, 'legal', '2026-11-14T04:35:00.000Z'),
    filed(DORA_INITIAL, '2026-11-14T05:40:00.000Z'),
    saved(NIS2_WARNING, 'early_warning', '2026-11-14T06:00:00.000Z'),
    requested(NIS2_WARNING, '2026-11-14T06:05:00.000Z'),
  ],
  [LOGIN.id]: [
    decision('eu-dora', 'major', [PAYMENTS], '2026-11-11T11:30:00.000Z'),
    ...NOT_NOTIFIABLE('2026-11-11', '11'),
    saved(DORA_INITIAL, 'initial', '2026-11-11T15:00:00.000Z'),
    filed(DORA_INITIAL, '2026-11-11T16:10:00.000Z', {
      roles: ['legal'],
      reason: 'Legal Approver unreachable; filed to meet the regulator’s expectation.',
    }),
  ],
  [DRILL.id]: [
    {
      kind: 'drill_started',
      drill: {
        id: 'drill-430',
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: DRILL.createdAt,
        stopsBy: '2026-11-12T11:00:00.000Z',
        entityIds: null,
        by: 'acc-tomasz',
      },
    },
    decision('eu-dora', 'major', [PAYMENTS], '2026-11-12T09:30:00.000Z'),
  ],
  [BATCH.id]: [
    decision('eu-dora', 'not_major', [PAYMENTS], '2026-09-02T09:05:00.000Z'),
    ...NOT_NOTIFIABLE('2026-09-02', '09'),
  ],
};

/** The store holding every incident's evidence. */
export async function portfolioStore(): Promise<MemoryIncidentStore> {
  const store = createMemoryIncidentStore();
  for (const incident of PORTFOLIO_INCIDENTS) {
    for (const [index, change] of (PORTFOLIO_RECORDS[incident.id] ?? []).entries()) {
      await store.append({
        issueId: incident.id,
        issueKey: incident.key,
        expectedHead: index === 0 ? null : { seq: index, hash: `h${String(index)}` },
        idempotencyKey: `${incident.id}-${String(index)}`,
        requestHash: 'r',
        change,
        actor: 'acc-tomasz',
        at: incident.createdAt,
      });
    }
  }
  return store;
}

/**
 * Jira's search as the user: the incidents created in the period, newest
 * first, in the projects named; and the projects that hold incidents.
 */
export function fakeHistory(
  incidents: readonly TrackedIncident[] = PORTFOLIO_INCIDENTS,
  capped = false,
): IncidentHistoryPort & { readonly asked: (readonly string[])[] } {
  const asked: (readonly string[])[] = [];
  return {
    asked,
    createdBetween(start, end, _limit, projectKeys) {
      asked.push([start, end, ...(projectKeys ?? [])]);
      const found = incidents
        .filter(
          (incident) =>
            toEpochMs(incident.createdAt) >= toEpochMs(start) &&
            toEpochMs(incident.createdAt) < toEpochMs(end) &&
            (projectKeys === undefined || projectKeys.includes(incident.projectKey)),
        )
        .toSorted((a, b) => toEpochMs(b.createdAt) - toEpochMs(a.createdAt));
      return Promise.resolve({ incidents: found, capped });
    },
    incidentProjects() {
      return Promise.resolve([...new Set(incidents.map((incident) => incident.projectKey))]);
    },
  };
}
