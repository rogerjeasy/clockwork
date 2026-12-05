import { describe, expect, it } from 'vitest';
import type { DraftApproval } from '../drafts/approvals';
import type { DraftVersion } from '../drafts/draft';
import { evaluate } from '../evaluate';
import type { Decision } from '../obligations/decisions';
import type { IncidentRecords, Submission } from '../obligations/records';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import { drillReport, type DrillReportInput } from './report';

const AWARE = '2026-11-14T01:00:00.000Z';
const DORA = 'northwind-payments:eu-dora:initial';
const decide = (regimeId: string, entityId: string, outcome: string, at: string): Decision => ({
  id: `${regimeId}-${entityId}`,
  regimeId,
  entityIds: [entityId],
  kind: regimeId === 'us-sec-8k' ? 'materiality' : 'classification',
  outcome,
  decidedAt: at,
  decidedBy: 'acc-tomasz',
});
const submit = (obligationKey: string, submittedAt: string): Submission => ({
  id: `s-${obligationKey}`,
  obligationKey,
  submittedAt,
  recordedAt: submittedAt,
  recordedBy: 'acc-tomasz',
  channel: 'portal',
  reference: null,
});
const draft = (version: number, savedAt: string): DraftVersion => ({
  id: `v${String(version)}`,
  obligationKey: DORA,
  version,
  template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
  fields: {},
  contentHash: 'a'.repeat(64),
  savedBy: 'acc-tomasz',
  savedAt,
});
const approval = (version: number, at: string): DraftApproval => ({
  id: `a${String(version)}`,
  obligationKey: DORA,
  version,
  contentHash: 'a'.repeat(64),
  role: 'legal',
  by: 'acc-priya',
  at,
  comment: null,
});

function input(records: Partial<IncidentRecords>, endedAt: string): DrillReportInput {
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
    now: endedAt,
  });
  return {
    awarenessAt: AWARE,
    endedAt,
    obligations,
    decisions: full.decisions,
    submissions: full.submissions,
    drafts: [],
    approvals: [],
    events: [],
  };
}

describe('drillReport', () => {
  it('scores each obligation against its virtual deadline', () => {
    const decided = decide('eu-dora', 'northwind-payments', 'major', '2026-11-14T02:00:00.000Z');
    const report = drillReport(
      input(
        { decisions: [decided], submissions: [submit(DORA, '2026-11-14T05:00:00.000Z')] },
        '2026-11-16T00:00:00.000Z',
      ),
    );
    const results = new Map(report.obligations.map((o) => [o.key, o.result]));
    expect(results.get(DORA)).toBe('met');
    // NIS2's early warning was never decided and its 24 h clock ran out.
    expect(results.get('northwind-digital:eu-nis2:early_warning')).toBe('missed');
    expect(report.timeToClassifyMs).toBe(60 * 60_000);
    expect(report.timeToFirstNoticeMs).toBe(4 * 60 * 60_000);
    expect(report.endedAt).toBe('2026-11-16T00:00:00.000Z');
    expect(report.obligations.find((o) => o.key === DORA)).toMatchObject({
      title: 'DORA · Initial notification',
      submittedAt: '2026-11-14T05:00:00.000Z',
    });
  });

  it('tells a late filing, a deadline still open, and one found not required apart', () => {
    const decided = decide('eu-dora', 'northwind-payments', 'major', '2026-11-14T02:00:00.000Z');
    const late = drillReport(
      input(
        { decisions: [decided], submissions: [submit(DORA, '2026-11-14T07:00:00.000Z')] },
        '2026-11-14T08:00:00.000Z',
      ),
    );
    expect(late.obligations.find((o) => o.key === DORA)?.result).toBe('late');
    const open = drillReport(input({ decisions: [decided] }, '2026-11-14T03:00:00.000Z'));
    expect(open.obligations.find((o) => o.key === DORA)?.result).toBe('open');
    const notMajor = decide(
      'eu-dora',
      'northwind-payments',
      'not_major',
      '2026-11-14T02:00:00.000Z',
    );
    const notRequired = drillReport(input({ decisions: [notMajor] }, '2026-11-14T03:00:00.000Z'));
    expect(notRequired.obligations.find((o) => o.key === DORA)?.result).toBe('not_required');
    expect(notRequired.timeToFirstNoticeMs).toBeNull();
  });

  it('counts a filing without a deadline as met', () => {
    const base = input(
      { submissions: [submit(DORA, '2026-11-14T05:00:00.000Z')] },
      '2026-11-14T06:00:00.000Z',
    );
    const report = drillReport({
      ...base,
      obligations: base.obligations.map((o) => (o.key === DORA ? { ...o, dueAt: null } : o)),
    });
    expect(report.obligations.find((o) => o.key === DORA)).toMatchObject({
      dueAt: null,
      result: 'met',
    });
  });

  it('counts a deadline missed before a downgrade as missed', () => {
    // Major at 02:00, so due 06:00; downgraded at 08:00, after the deadline passed unmet.
    const major = decide('eu-dora', 'northwind-payments', 'major', '2026-11-14T02:00:00.000Z');
    const notMajor = {
      ...decide('eu-dora', 'northwind-payments', 'not_major', '2026-11-14T08:00:00.000Z'),
      id: 'downgrade',
    };
    const report = drillReport(input({ decisions: [major, notMajor] }, '2026-11-14T09:00:00.000Z'));
    expect(report.obligations.find((o) => o.key === DORA)?.result).toBe('missed');
  });

  it('measures approval latency, and lists the escalations at the instant each threshold was crossed', () => {
    const base = input({}, '2026-11-14T03:00:00.000Z');
    const report = drillReport({
      ...base,
      drafts: [draft(1, '2026-11-14T02:00:00.000Z'), draft(2, '2026-11-14T02:30:00.000Z')],
      approvals: [
        approval(1, '2026-11-14T02:20:00.000Z'),
        approval(2, '2026-11-14T03:30:00.000Z'),
        approval(9, '2026-11-14T03:40:00.000Z'),
      ],
      events: [
        { change: null, at: AWARE },
        {
          change: {
            kind: 'escalation',
            obligationKey: DORA,
            threshold: 0.5,
            clockId: 'c',
            startedAt: AWARE,
            dueAt: '2026-11-15T01:00:00.000Z',
            extensionId: null,
            mentioned: [],
          },
          // A beat noticed it later; the report says when it happened.
          at: '2026-11-14T13:40:00.000Z',
        },
        {
          change: {
            kind: 'escalation',
            obligationKey: 'gone',
            threshold: 1,
            clockId: 'c',
            startedAt: AWARE,
            dueAt: AWARE,
            extensionId: null,
            mentioned: [],
          },
          at: '2026-11-14T14:00:00.000Z',
        },
      ],
    });
    expect(report.approvals).toEqual({ count: 2, averageMs: 40 * 60_000, longestMs: 60 * 60_000 });
    expect(report.escalations).toEqual([
      { title: 'gone', threshold: 1, at: AWARE },
      { title: 'DORA · Initial notification', threshold: 0.5, at: '2026-11-14T13:00:00.000Z' },
    ]);
    expect(report.timeToClassifyMs).toBeNull();
    expect(drillReport(base).approvals).toEqual({ count: 0, averageMs: null, longestMs: null });
  });
});
