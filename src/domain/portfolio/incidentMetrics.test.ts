import type { Role } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { ApprovalRequest, DraftApproval } from '../drafts/approvals';
import { evaluate } from '../evaluate';
import type { Decision } from '../obligations/decisions';
import type { IncidentRecords, Submission } from '../obligations/records';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import { incidentMetrics } from './incidentMetrics';

const AWARE = '2026-11-14T01:12:00.000Z';
const NOW = '2026-11-14T10:00:00.000Z';
const PAYMENTS = 'northwind-payments';
const DIGITAL = 'northwind-digital';
const DORA_INITIAL = `${PAYMENTS}:eu-dora:initial`;
const DORA_FINAL = `${PAYMENTS}:eu-dora:final`;
const NIS2_WARNING = `${DIGITAL}:eu-nis2:early_warning`;
const GDPR_SUBJECTS = `${PAYMENTS}:eu-gdpr:data_subjects`;

const decide = (
  regimeId: string,
  entityIds: string[],
  outcome: string,
  decidedAt: string,
): Decision => ({
  id: `${regimeId}-${outcome}-${decidedAt}`,
  regimeId,
  entityIds,
  kind: regimeId === 'eu-gdpr' ? 'data_risk' : 'classification',
  outcome,
  decidedAt,
  decidedBy: 'acc-tomasz',
});

const filed = (
  obligationKey: string,
  submittedAt: string,
  unapproved?: Submission['unapproved'],
): Submission => ({
  id: `${obligationKey}-${submittedAt}`,
  obligationKey,
  submittedAt,
  recordedAt: submittedAt,
  recordedBy: 'acc-tomasz',
  channel: 'portal',
  reference: null,
  ...(unapproved && { unapproved }),
});

const approved = (
  obligationKey: string,
  version: number,
  role: Role,
  at: string,
): DraftApproval => ({
  id: `${obligationKey}-${String(version)}-${role}`,
  obligationKey,
  version,
  contentHash: 'a'.repeat(64),
  role,
  by: 'acc-priya',
  at,
  comment: null,
});

const asked = (obligationKey: string, at: string): ApprovalRequest => ({
  id: `request-${obligationKey}-${at}`,
  obligationKey,
  version: 1,
  roles: ['legal'],
  mentioned: ['acc-priya'],
  by: 'acc-tomasz',
  at,
});

function metrics(
  records: Partial<IncidentRecords>,
  extra: { approvals?: DraftApproval[]; requests?: ApprovalRequest[]; now?: string } = {},
) {
  const full: IncidentRecords = {
    entityIds: null,
    decisions: [],
    submissions: [],
    pauses: [],
    extensions: [],
    manualObligations: [],
    ...records,
  };
  const { obligations } = evaluate({
    profile: DEMO_PROFILE,
    regimes: BUILTIN_REGIMES,
    incident: { awarenessAt: AWARE, ...full },
    now: extra.now ?? NOW,
  });
  return incidentMetrics({
    awarenessAt: AWARE,
    records: full,
    approvals: extra.approvals ?? [],
    requests: extra.requests ?? [],
    obligations,
    regimes: BUILTIN_REGIMES,
  });
}

const DECIDED = [
  decide('eu-dora', [PAYMENTS], 'major', '2026-11-14T01:44:00.000Z'),
  decide('eu-nis2', [DIGITAL], 'significant', '2026-11-14T01:50:00.000Z'),
  decide('eu-gdpr', [PAYMENTS, DIGITAL], 'risk', '2026-11-14T01:55:00.000Z'),
  decide('us-sec-8k', ['northwind-holdings'], 'not_material', '2026-11-14T02:10:00.000Z'),
];

describe('an incident’s figures for the portfolio (F11)', () => {
  it('has nothing to measure before anyone decides or files', () => {
    const result = metrics({});
    expect(result).toMatchObject({
      classifiedAt: null,
      timeToClassifyMs: null,
      firstNotification: null,
      regimes: [],
      approvals: { latenciesMs: [], pending: 0 },
      unapprovedFilings: 0,
    });
    // Every applicable obligation still waits on its decision; the DORA backstop has not passed.
    expect(result.deadlines.open).toBeGreaterThan(0);
    expect(result.deadlines.overdue).toBe(0);
  });

  it('times the classification from awareness to the first decision on any regime', () => {
    const result = metrics({ decisions: DECIDED.toReversed() });
    expect(result.classifiedAt).toBe('2026-11-14T01:44:00.000Z');
    expect(result.timeToClassifyMs).toBe(32 * 60_000);
  });

  it('names the regimes a decision found notifiable, and not those found otherwise', () => {
    const result = metrics({ decisions: DECIDED });
    expect(result.regimes).toEqual([
      { id: 'eu-dora', shortName: 'DORA' },
      { id: 'eu-nis2', shortName: 'NIS2' },
      { id: 'eu-gdpr', shortName: 'GDPR' },
    ]);
  });

  it('reads the latest decision: a regime downgraded after triggering no longer counts', () => {
    const result = metrics({
      decisions: [
        decide('eu-dora', [PAYMENTS], 'major', '2026-11-14T01:44:00.000Z'),
        decide('eu-dora', [PAYMENTS], 'not_major', '2026-11-14T03:00:00.000Z'),
      ],
    });
    expect(result.regimes).toEqual([]);
  });

  it('measures the first notice filed against its deadline', () => {
    const result = metrics({
      decisions: DECIDED,
      // Filed again later, as an update: the first filing is the one that met the deadline.
      submissions: [
        filed(DORA_INITIAL, '2026-11-14T07:00:00.000Z'),
        filed(DORA_INITIAL, '2026-11-14T05:40:00.000Z'),
      ],
    });
    expect(result.firstNotification).toEqual({
      title: 'DORA · Initial notification',
      counterpart: 'Central Bank of Ireland',
      submittedAt: '2026-11-14T05:40:00.000Z',
      dueAt: '2026-11-14T05:44:00.000Z',
      afterAwarenessMs: (4 * 60 + 28) * 60_000,
      marginMs: 4 * 60_000,
    });
    expect(result.deadlines.onTime).toBe(1);
  });

  it('counts a notice filed after its deadline as late, with a negative margin', () => {
    const result = metrics({
      decisions: DECIDED,
      submissions: [filed(DORA_INITIAL, '2026-11-14T06:00:00.000Z')],
    });
    expect(result.firstNotification?.marginMs).toBe(-16 * 60_000);
    expect(result.deadlines).toMatchObject({ onTime: 0, late: 1 });
  });

  it('gives a notice with no statutory deadline no margin', () => {
    const result = metrics({
      decisions: [decide('eu-gdpr', [PAYMENTS, DIGITAL], 'high_risk', '2026-11-14T01:55:00.000Z')],
      submissions: [filed(GDPR_SUBJECTS, '2026-11-14T03:00:00.000Z')],
    });
    expect(result.firstNotification).toMatchObject({ dueAt: null, marginMs: null });
    expect(result.deadlines).toMatchObject({ onTime: 0, late: 0 });
  });

  it('skips a filing for an obligation this version no longer evaluates', () => {
    const result = metrics({
      decisions: DECIDED,
      submissions: [
        filed('northwind-payments:eu-retired:initial', '2026-11-14T02:00:00.000Z'),
        filed(DORA_INITIAL, '2026-11-14T05:40:00.000Z'),
      ],
    });
    expect(result.firstNotification?.title).toBe('DORA · Initial notification');
  });

  it('counts a deadline still unfiled past due as overdue now', () => {
    const result = metrics({ decisions: DECIDED });
    expect(result.deadlines).toMatchObject({ onTime: 0, late: 0, overdue: 1 });
  });

  it('counts a deadline missed before a downgrade as late, and no longer open', () => {
    const result = metrics({
      decisions: [
        decide('eu-dora', [PAYMENTS], 'major', '2026-11-14T01:44:00.000Z'),
        decide('eu-dora', [PAYMENTS], 'not_major', '2026-11-14T07:00:00.000Z'),
      ],
    });
    expect(result.deadlines).toMatchObject({ late: 1, overdue: 0 });
  });

  it('counts filings made without the approvals their rule requires', () => {
    const result = metrics({
      decisions: DECIDED,
      submissions: [
        filed(DORA_INITIAL, '2026-11-14T05:40:00.000Z', {
          roles: ['legal'],
          reason: 'Legal unreachable',
        }),
      ],
    });
    expect(result.unapprovedFilings).toBe(1);
  });

  it('times approval from the first request to the first fully approved version', () => {
    const result = metrics(
      { decisions: DECIDED },
      {
        requests: [
          asked(DORA_INITIAL, '2026-11-14T04:10:00.000Z'),
          asked(DORA_INITIAL, '2026-11-14T04:00:00.000Z'),
        ],
        approvals: [
          // Given before anyone asked: it does not end the wait.
          approved(DORA_INITIAL, 1, 'legal', '2026-11-14T03:50:00.000Z'),
          approved(DORA_INITIAL, 2, 'legal', '2026-11-14T04:45:00.000Z'),
          approved(DORA_INITIAL, 3, 'legal', '2026-11-14T04:30:00.000Z'),
        ],
      },
    );
    expect(result.approvals).toEqual({ latenciesMs: [30 * 60_000], pending: 0 });
  });

  it('waits for every required role, and counts a notice still owed as pending', () => {
    const result = metrics(
      { decisions: DECIDED },
      {
        now: '2026-11-14T04:20:00.000Z',
        requests: [asked(NIS2_WARNING, '2026-11-14T04:00:00.000Z')],
        approvals: [],
      },
    );
    expect(result.approvals).toEqual({ latenciesMs: [], pending: 1 });
  });

  it('ignores a notice whose rule asks for no approval, or nobody asked to approve', () => {
    const result = metrics(
      {
        manualObligations: [
          {
            id: 'm1',
            label: 'Customer notice',
            counterpart: 'Acme Ltd',
            dueAt: '2026-11-14T12:00:00.000Z',
            ownerAccount: null,
            createdAt: AWARE,
            createdBy: 'acc-tomasz',
          },
        ],
      },
      { requests: [asked('manual:m1', '2026-11-14T04:00:00.000Z')] },
    );
    expect(result.approvals).toEqual({ latenciesMs: [], pending: 0 });
  });

  it('needs both roles where the rule names two, and does not chase a notice already filed', () => {
    const result = metrics(
      {
        decisions: DECIDED,
        submissions: [filed(DORA_FINAL, '2026-11-14T09:00:00.000Z')],
      },
      {
        requests: [asked(DORA_FINAL, '2026-11-14T08:00:00.000Z')],
        approvals: [approved(DORA_FINAL, 1, 'legal', '2026-11-14T08:30:00.000Z')],
      },
    );
    expect(result.approvals).toEqual({ latenciesMs: [], pending: 0 });
  });
});
