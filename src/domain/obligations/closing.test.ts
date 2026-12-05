import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import { blocksClosing, stillOwed } from './closing';
import type { ObligationState, ObligationView } from './view';

const [base] = evaluate({
  profile: DEMO_PROFILE,
  regimes: BUILTIN_REGIMES,
  incident: {
    awarenessAt: '2026-11-14T01:12:00.000Z',
    entityIds: null,
    decisions: [],
    submissions: [],
    pauses: [],
    extensions: [],
    manualObligations: [],
  },
  now: '2026-11-14T02:00:00.000Z',
}).obligations;
if (!base) throw new Error('The demo profile has obligations');
const first = base;

const view = (
  state: ObligationState,
  missedBeforeDowngrade: string | null = null,
): ObligationView => ({ ...first, state, missedBeforeDowngrade });

describe('which obligations are still owed (F11)', () => {
  it.each<ObligationState>([
    'needs_decision',
    'not_started',
    'running',
    'due_soon',
    'overdue',
    'target',
    'target_passed',
    'paused',
  ])('counts %s as still owed', (state) => {
    expect(stillOwed(view(state))).toBe(true);
  });

  it.each<ObligationState>(['submitted', 'not_required'])('counts %s as done', (state) => {
    expect(stillOwed(view(state))).toBe(false);
  });

  it('leaves out a deadline missed before a downgrade: nobody can act on it any more', () => {
    expect(stillOwed(view('overdue', '2026-11-14T05:44:00.000Z'))).toBe(false);
  });
});

describe('which obligations keep an incident from closing (F11 workflow guard, ADR-40)', () => {
  it.each<ObligationState>(['needs_decision', 'running', 'due_soon', 'overdue'])(
    'blocks on a hard deadline that is owed now: %s',
    (state) => {
      expect(blocksClosing(view(state))).toBe(true);
    },
  );

  it.each<ObligationState>(['not_started', 'paused', 'submitted', 'not_required'])(
    'lets %s through: nothing is owed by a deadline now',
    (state) => {
      expect(blocksClosing(view(state))).toBe(false);
    },
  );

  it('lets a soft target through, running or passed', () => {
    expect(blocksClosing({ ...view('target'), mode: 'soft' })).toBe(false);
    expect(blocksClosing({ ...view('target_passed'), mode: 'soft' })).toBe(false);
    expect(blocksClosing({ ...view('needs_decision'), mode: 'soft' })).toBe(false);
  });

  it('lets a deadline missed before a downgrade through: nobody can act on it any more', () => {
    expect(blocksClosing(view('overdue', '2026-11-14T05:44:00.000Z'))).toBe(false);
  });
});
