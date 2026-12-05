import { describe, expect, it } from 'vitest';
import {
  drillMark,
  drillSettled,
  drillStopped,
  drillTimeline,
  incidentNow,
  isDrill,
  type DrillRecord,
  type DrillStart,
} from './drill';

const start: DrillStart = {
  id: 'd1',
  scenario: 'dora-payments-outage',
  compression: 60,
  startedAt: '2026-11-14T01:00:00.000Z',
  stopsBy: '2026-11-14T02:30:00.000Z',
  entityIds: null,
  by: 'acc-1',
};
const running: DrillRecord = { start, end: null };

describe('isDrill', () => {
  it('is true only when the chain recorded the drill’s start', () => {
    expect(isDrill({ drill: running })).toBe(true);
    expect(isDrill({})).toBe(false);
    expect(isDrill({ drill: undefined })).toBe(false);
  });
});

describe('incidentNow', () => {
  it('is the real time for a real incident', () => {
    expect(incidentNow({}, '2026-11-14T01:04:00.000Z')).toBe('2026-11-14T01:04:00.000Z');
    expect(incidentNow({ drill: undefined }, '2026-11-14T01:04:00.000Z')).toBe(
      '2026-11-14T01:04:00.000Z',
    );
  });

  it('is the virtual time for a drill', () => {
    expect(incidentNow({ drill: running }, '2026-11-14T01:04:00.000Z')).toBe(
      '2026-11-14T05:00:00.000Z',
    );
  });

  it('stands still once the drill ended', () => {
    const ended: DrillRecord = {
      start,
      end: { drillId: 'd1', reason: 'ended', endedAt: '2026-11-14T01:04:00.000Z', by: 'acc-1' },
    };
    expect(incidentNow({ drill: ended }, '2026-11-20T00:00:00.000Z')).toBe(
      '2026-11-14T05:00:00.000Z',
    );
  });
});

describe('drillTimeline', () => {
  it('stops at the time limit when the end was recorded after it', () => {
    const late: DrillRecord = {
      start,
      end: {
        drillId: 'd1',
        reason: 'time_limit',
        endedAt: '2026-11-14T02:31:00.000Z',
        by: 'system',
      },
    };
    expect(drillTimeline(late).stopsAt).toBe(start.stopsBy);
    expect(drillTimeline(running)).toEqual({
      startedAt: start.startedAt,
      compression: 60,
      stopsAt: start.stopsBy,
    });
  });
});

describe('drillStopped', () => {
  it('runs until ended or past its time limit', () => {
    expect(drillStopped(running, '2026-11-14T02:00:00.000Z')).toBe(false);
    expect(drillStopped(running, '2026-11-14T02:30:00.000Z')).toBe(true);
    const ended: DrillRecord = {
      start,
      end: { drillId: 'd1', reason: 'ended', endedAt: '2026-11-14T01:10:00.000Z', by: 'acc-1' },
    };
    expect(drillStopped(ended, '2026-11-14T01:11:00.000Z')).toBe(true);
  });
});

describe('drillSettled', () => {
  it('needs at least one obligation, all closed', () => {
    expect(drillSettled([])).toBe(false);
    expect(drillSettled([{ state: 'submitted' }, { state: 'not_required' }])).toBe(true);
    expect(drillSettled([{ state: 'submitted' }, { state: 'overdue' }])).toBe(false);
  });
});

describe('drillMark', () => {
  it('names the scenario and says whether the drill ended', () => {
    expect(drillMark(running)).toEqual({
      id: 'd1',
      scenarioTitle: 'DORA payments outage',
      startedAt: start.startedAt,
      compression: 60,
      stopsAt: start.stopsBy,
      ended: false,
    });
    const ended: DrillRecord = {
      start,
      end: { drillId: 'd1', reason: 'ended', endedAt: '2026-11-14T01:10:00.000Z', by: 'acc-1' },
    };
    expect(drillMark(ended)).toMatchObject({ stopsAt: '2026-11-14T01:10:00.000Z', ended: true });
  });
});
