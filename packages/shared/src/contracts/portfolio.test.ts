import { describe, expect, it } from 'vitest';
import { CLOCKWORK_LABELS } from '../labels';
import { contracts } from './registry';

const get = contracts['v1.portfolio.get'];

const tally = { count: 0, issueKeys: [] };
const EMPTY_VIEW = {
  generatedAt: '2026-11-14T10:00:00.000Z',
  period: {
    id: 'last_90_days',
    start: '2026-08-16T10:00:00.000Z',
    end: '2026-11-14T10:00:00.000Z',
    zone: 'UTC',
  },
  profile: 'ready',
  scope: 'site',
  limit: 500,
  truncated: false,
  excluded: { drill: 0 },
  figures: {
    incidents: { count: 0, demo: 0 },
    withOpenObligations: tally,
    timeToClassify: { ...tally, medianMs: null, longestMs: null },
    firstNotification: {
      ...tally,
      onTime: 0,
      late: 0,
      medianAfterAwarenessMs: null,
      medianMarginMs: null,
    },
    deadlines: { onTime: tally, late: tally, overdue: tally },
    approvalLatency: { ...tally, medianMs: null, longestMs: null, pending: 0 },
    unapprovedFilings: tally,
    regimes: [],
  },
  incidents: [],
};

describe('v1.portfolio.get (F11)', () => {
  it('defaults to the last 90 days and takes the caller’s zone for calendar periods', () => {
    expect(get.input.parse({})).toEqual({ period: 'last_90_days' });
    expect(get.input.parse({ period: 'previous_quarter', zone: 'Europe/Dublin' })).toEqual({
      period: 'previous_quarter',
      zone: 'Europe/Dublin',
    });
  });

  it('refuses an unknown period, a zone that is not one, and any other key', () => {
    expect(get.input.safeParse({ period: 'forever' }).success).toBe(false);
    expect(get.input.safeParse({ zone: 'Mars/Olympus' }).success).toBe(false);
    expect(get.input.safeParse({ projectKey: 'INC' }).success).toBe(false);
  });

  it('answers with figures that each carry the incidents behind them', () => {
    expect(get.output.safeParse(EMPTY_VIEW).success).toBe(true);
    expect(
      get.output.safeParse({ ...EMPTY_VIEW, figures: { ...EMPTY_VIEW.figures, regimes: [{}] } })
        .success,
    ).toBe(false);
  });

  it('names the labels that mark drills and demo incidents once', () => {
    expect(CLOCKWORK_LABELS).toEqual({ drill: 'clockwork-drill', demo: 'clockwork-demo' });
  });
});
