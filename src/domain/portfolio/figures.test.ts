import type { PortfolioIncident } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { median, portfolioFigures } from './figures';

const HOUR = 3_600_000;

const row = (issueKey: string, overrides: Partial<PortfolioIncident> = {}): PortfolioIncident => ({
  issueKey,
  summary: 'Card payments failing',
  project: { key: 'INC', name: 'Incidents' },
  awarenessAt: '2026-11-14T01:12:00.000Z',
  demo: false,
  classifiedAt: null,
  timeToClassifyMs: null,
  firstNotification: null,
  deadlines: { onTime: 0, late: 0, overdue: 0, open: 0 },
  regimes: [],
  approvals: { latenciesMs: [], pending: 0 },
  unapprovedFilings: 0,
  ...overrides,
});

const notice = (afterAwarenessMs: number, marginMs: number | null) => ({
  title: 'DORA · Initial notification',
  counterpart: 'Central Bank of Ireland',
  submittedAt: '2026-11-14T05:40:00.000Z',
  dueAt: marginMs === null ? null : '2026-11-14T05:44:00.000Z',
  afterAwarenessMs,
  marginMs,
});

const DORA = { id: 'eu-dora', shortName: 'DORA' };
const GDPR = { id: 'eu-gdpr', shortName: 'GDPR' };
const NIS2 = { id: 'eu-nis2', shortName: 'NIS2' };

describe('the median', () => {
  it('is null for nothing, the middle value for an odd count, the rounded mean of the middle two otherwise', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 2, 3])).toBe(3);
    expect(median([1, 2])).toBe(2);
  });
});

describe('the portfolio’s figures (F11)', () => {
  it('reads empty for a period without incidents', () => {
    const figures = portfolioFigures([]);
    expect(figures.incidents).toEqual({ count: 0, demo: 0 });
    expect(figures.timeToClassify).toEqual({
      count: 0,
      issueKeys: [],
      medianMs: null,
      longestMs: null,
    });
    expect(figures.regimes).toEqual([]);
  });

  it('summarises each figure with the incidents behind it', () => {
    const figures = portfolioFigures([
      row('INC-1', {
        demo: true,
        timeToClassifyMs: HOUR,
        firstNotification: notice(4 * HOUR, 10 * 60_000),
        deadlines: { onTime: 2, late: 0, overdue: 0, open: 1 },
        regimes: [DORA, GDPR],
        approvals: { latenciesMs: [HOUR, 3 * HOUR], pending: 0 },
      }),
      row('INC-2', {
        timeToClassifyMs: 3 * HOUR,
        firstNotification: notice(6 * HOUR, -HOUR),
        deadlines: { onTime: 0, late: 1, overdue: 2, open: 2 },
        regimes: [GDPR, NIS2],
        approvals: { latenciesMs: [], pending: 1 },
        unapprovedFilings: 1,
      }),
      row('INC-3', { firstNotification: notice(2 * HOUR, null), regimes: [DORA] }),
      row('INC-4'),
    ]);
    expect(figures.incidents).toEqual({ count: 4, demo: 1 });
    expect(figures.withOpenObligations).toEqual({ count: 2, issueKeys: ['INC-1', 'INC-2'] });
    expect(figures.timeToClassify).toEqual({
      count: 2,
      issueKeys: ['INC-1', 'INC-2'],
      medianMs: 2 * HOUR,
      longestMs: 3 * HOUR,
    });
    expect(figures.firstNotification).toEqual({
      count: 3,
      issueKeys: ['INC-1', 'INC-2', 'INC-3'],
      onTime: 1,
      late: 1,
      medianAfterAwarenessMs: 4 * HOUR,
      medianMarginMs: Math.round((10 * 60_000 - HOUR) / 2),
    });
    expect(figures.deadlines).toEqual({
      onTime: { count: 2, issueKeys: ['INC-1'] },
      late: { count: 1, issueKeys: ['INC-2'] },
      overdue: { count: 2, issueKeys: ['INC-2'] },
    });
    expect(figures.approvalLatency).toEqual({
      count: 2,
      issueKeys: ['INC-1', 'INC-2'],
      medianMs: 2 * HOUR,
      longestMs: 3 * HOUR,
      pending: 1,
    });
    expect(figures.unapprovedFilings).toEqual({ count: 1, issueKeys: ['INC-2'] });
    // Most triggered first; ties by name.
    expect(figures.regimes).toEqual([
      { id: 'eu-dora', shortName: 'DORA', count: 2, issueKeys: ['INC-1', 'INC-3'] },
      { id: 'eu-gdpr', shortName: 'GDPR', count: 2, issueKeys: ['INC-1', 'INC-2'] },
      { id: 'eu-nis2', shortName: 'NIS2', count: 1, issueKeys: ['INC-2'] },
    ]);
  });
});
