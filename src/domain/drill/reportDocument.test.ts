import { describe, expect, it } from 'vitest';
import { drillReportDocument, type DrillReportDocumentInput } from './reportDocument';

const input = (
  overrides: Partial<DrillReportDocumentInput['report']> = {},
): DrillReportDocumentInput => ({
  issueKey: 'INC-900',
  summary: 'DRILL · Card authorisation failures, EU',
  scenarioTitle: 'DORA: payments outage',
  compression: 60,
  startedByName: 'Maya Chen',
  startedAt: '2026-11-14T01:00:00.000Z',
  endedAt: '2026-11-15T01:00:00.000Z',
  endReason: 'completed',
  zone: 'Europe/Dublin',
  report: {
    endedAt: '2026-11-15T01:00:00.000Z',
    obligations: [
      {
        key: 'k1',
        title: 'DORA · Initial notification',
        counterpart: 'Central Bank of Ireland',
        dueAt: '2026-11-14T06:00:00.000Z',
        submittedAt: '2026-11-14T05:00:00.000Z',
        result: 'met',
      },
      {
        key: 'k2',
        title: 'NIS2 · Early warning',
        counterpart: 'NCSC Ireland',
        dueAt: null,
        submittedAt: null,
        result: 'open',
      },
    ],
    timeToClassifyMs: 45 * 60_000,
    timeToFirstNoticeMs: null,
    approvals: { count: 2, averageMs: 30 * 60_000, longestMs: 50 * 60_000 },
    escalations: [
      { title: 'DORA · Initial notification', threshold: 0.5, at: '2026-11-14T03:30:00.000Z' },
    ],
    ...overrides,
  },
});

describe('drillReportDocument', () => {
  it('words the drill, its pace, each deadline and each escalation', () => {
    const doc = drillReportDocument(input());
    expect(doc.title).toBe('DRILL report · INC-900');
    expect(doc.generatedAt).toBe('2026-11-15T01:00:00.000Z');
    expect(doc.meta).toContainEqual(['Clocks ran at', '60× real time']);
    expect(doc.meta).toContainEqual(['Why it ended', 'Every obligation was closed']);
    expect(doc.meta).toContainEqual(['Started', '2026-11-14 01:00 GMT (01:00 UTC)']);
    const [pace, obligations, escalations] = doc.sections;
    expect(pace?.lines).toEqual([
      'Every time below is on the drill’s virtual timeline.',
      'Time to classify: 45 min',
      'Time to first notice: Not reached',
      'Approval latency: 2 approvals, 30 min on average, 50 min at most',
    ]);
    expect(obligations?.lines).toEqual([
      'DORA · Initial notification (Central Bank of Ireland): Met · due 2026-11-14 06:00 GMT (06:00 UTC) · filed 2026-11-14 05:00 GMT (05:00 UTC)',
      'NIS2 · Early warning (NCSC Ireland): Still open · no deadline',
    ]);
    expect(escalations?.lines).toEqual([
      '2026-11-14 03:30 GMT (03:30 UTC) · DORA · Initial notification: 50 % of the time used',
    ]);
    expect(doc.footer).toContain('tabletop exercise');
  });

  it('says when no approval was given', () => {
    const doc = drillReportDocument(
      input({ approvals: { count: 0, averageMs: null, longestMs: null } }),
    );
    expect(doc.sections[0]?.lines.at(-1)).toBe('Approval latency: No approvals given');
  });
});
