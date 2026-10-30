import { describe, expect, it } from 'vitest';
import { boardOrder, liveState, type LiveInput } from './live';

const base: LiveInput = {
  key: 'a',
  state: 'running',
  timing: 'running',
  awaitingDecision: false,
  startedAt: '2026-11-14T01:00:00.000Z',
  dueAt: '2026-11-14T05:00:00.000Z',
  mode: 'hard',
};

describe('liveState', () => {
  it('re-derives a running clock as time passes', () => {
    expect(liveState(base, '2026-11-14T04:00:00.000Z')).toEqual({
      state: 'due_soon',
      timing: 'due_soon',
    });
    expect(liveState(base, '2026-11-14T05:00:00.000Z')).toEqual({
      state: 'overdue',
      timing: 'overdue',
    });
  });

  it('keeps a pending decision as needs-decision until its clock passes, then shows overdue', () => {
    const pending = { ...base, state: 'needs_decision' as const, awaitingDecision: true };
    expect(liveState(pending, '2026-11-14T04:00:00.000Z')).toEqual({
      state: 'needs_decision',
      timing: 'due_soon',
    });
    expect(liveState(pending, '2026-11-14T06:00:00.000Z')).toEqual({
      state: 'overdue',
      timing: 'overdue',
    });
  });

  it('keeps a hard overdue overdue: only a new board can move a deadline back', () => {
    const missed = {
      ...base,
      state: 'overdue' as const,
      timing: 'overdue' as const,
      dueAt: '2026-11-15T05:00:00.000Z',
    };
    expect(liveState(missed, '2026-11-14T06:00:00.000Z')).toEqual({
      state: 'overdue',
      timing: 'overdue',
    });
  });

  it('moves a soft clock to target passed, never overdue', () => {
    const soft = {
      ...base,
      state: 'target' as const,
      timing: 'target' as const,
      mode: 'soft' as const,
    };
    expect(liveState(soft, '2026-11-14T06:00:00.000Z')).toEqual({
      state: 'target_passed',
      timing: 'target_passed',
    });
  });

  it('leaves states that time does not change alone', () => {
    for (const state of ['paused', 'submitted', 'not_started', 'not_required'] as const) {
      expect(liveState({ ...base, state, timing: null }, '2026-11-15T00:00:00.000Z')).toEqual({
        state,
        timing: null,
      });
    }
    const noWindow = {
      ...base,
      state: 'needs_decision' as const,
      timing: null,
      startedAt: null,
      dueAt: null,
    };
    expect(liveState(noWindow, '2026-11-15T00:00:00.000Z')).toEqual({
      state: 'needs_decision',
      timing: null,
    });
  });
});

describe('boardOrder (DESIGN.md S2)', () => {
  it('pins overdue first, then decisions needed, then by due time, then what is done', () => {
    const row = (key: string, state: LiveInput['state'], dueAt: string | null) => ({
      key,
      state,
      dueAt,
    });
    const rows = [
      row('done', 'submitted', null),
      row('later', 'running', '2026-11-16T00:00:00.000Z'),
      row('cleared', 'not_required', null),
      row('decide', 'needs_decision', null),
      row('late', 'overdue', '2026-11-14T00:00:00.000Z'),
      row('paused', 'paused', '2026-11-15T12:00:00.000Z'),
      row('soon', 'due_soon', '2026-11-15T00:00:00.000Z'),
      row('waiting', 'not_started', null),
      row('decide-timed', 'needs_decision', '2026-11-15T06:00:00.000Z'),
    ];
    expect(rows.toSorted(boardOrder).map((r) => r.key)).toEqual([
      'late',
      'decide-timed',
      'decide',
      'soon',
      'paused',
      'later',
      'waiting',
      'done',
      'cleared',
    ]);
  });
});
