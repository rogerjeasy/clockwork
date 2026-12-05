import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import type { RecordChange } from '../evidence/changes';
import type { Regime } from '@clockwork/shared/rules';
import type { Decision } from '../obligations/decisions';
import type { Extension, Pause } from '../obligations/records';
import {
  escalationsDue,
  firedEscalations,
  nextCrossing,
  thresholdCrossedAt,
  type Escalation,
} from './escalations';

const AWARE = '2026-11-14T01:12:00.000Z';
const DORA = 'northwind-payments:eu-dora:initial';
const LONG_AGO = '2026-01-01T00:00:00.000Z';
const major = {
  id: 'd1',
  regimeId: 'eu-dora',
  entityIds: ['northwind-payments'],
  kind: 'classification' as const,
  outcome: 'major',
  decidedAt: '2026-11-14T01:44:00.000Z',
  decidedBy: 'acc-tomasz',
};

function at(
  now: string,
  decisions: readonly Decision[] = [major],
  records: { pauses?: readonly Pause[]; extensions?: readonly Extension[] } = {},
  regimes: readonly Regime[] = BUILTIN_REGIMES,
) {
  return evaluate({
    profile: DEMO_PROFILE,
    regimes,
    now,
    incident: {
      awarenessAt: AWARE,
      entityIds: ['northwind-payments'],
      decisions,
      submissions: [],
      pauses: records.pauses ?? [],
      extensions: records.extensions ?? [],
      manualObligations: [],
    },
  });
}

/** Records what `escalationsDue` returned, as the tick would. */
function record(due: readonly Escalation[]): RecordChange[] {
  return due.map((escalation) => ({
    kind: 'escalation',
    obligationKey: escalation.obligation.key,
    threshold: escalation.threshold,
    ...escalation.window,
    extensionId: escalation.extensionId,
    mentioned: [],
  }));
}

const doraInitial = (due: readonly Escalation[]) =>
  due.filter((escalation) => escalation.obligation.key === DORA);

describe('escalationsDue', () => {
  it('chases once per obligation, at the highest threshold crossed, keyed by its clock window', () => {
    // DORA initial: 01:44 to 05:44; at 04:50 it is past 75 % (04:44) but not 90 % (05:20).
    const due = escalationsDue(at('2026-11-14T04:50:00.000Z'), new Map(), LONG_AGO).filter(
      (escalation) => escalation.obligation.key === 'northwind-payments:eu-dora:initial',
    );
    expect(due.map((escalation) => escalation.threshold)).toEqual([0.75]);
    expect(due[0]?.key).toBe(
      'esc:northwind-payments:eu-dora:initial:from_classification@2026-11-14T01:44:00.000Z+base:0.75',
    );
  });

  it('includes the overdue threshold', () => {
    const due = escalationsDue(at('2026-11-14T06:00:00.000Z'), new Map(), LONG_AGO).filter(
      (escalation) => escalation.obligation.key === 'northwind-payments:eu-dora:initial',
    );
    expect(due.at(-1)?.threshold).toBe(1);
  });

  it('chases a clock that runs while its decision is pending', () => {
    // GDPR Art. 33 runs 72 h from awareness during the DPO's assessment.
    const due = escalationsDue(at('2026-11-16T01:12:00.000Z', []), new Map(), LONG_AGO);
    expect(
      due.some(
        (escalation) =>
          escalation.obligation.key === 'northwind-payments:eu-gdpr:supervisory_authority',
      ),
    ).toBe(true);
  });

  it('starts afresh when a different clock comes to govern', () => {
    const before = escalationsDue(at('2026-11-14T14:00:00.000Z', []), new Map(), LONG_AGO);
    const after = escalationsDue(
      at('2026-11-14T16:40:00.000Z', [{ ...major, decidedAt: '2026-11-14T14:30:00.000Z' }]),
      new Map(),
      LONG_AGO,
    );
    const keyOf = (list: typeof before) =>
      list.find((escalation) => escalation.obligation.key === 'northwind-payments:eu-dora:initial')
        ?.key;
    expect(keyOf(before)).not.toBe(keyOf(after));
  });

  it('leaves out an obligation whose threshold, or a higher one, is already recorded', () => {
    const evaluation = at('2026-11-14T04:50:00.000Z');
    const [first] = escalationsDue(evaluation, new Map(), LONG_AGO).filter(
      (escalation) => escalation.obligation.key === 'northwind-payments:eu-dora:initial',
    );
    if (!first) throw new Error('expected an escalation');
    const recorded = (threshold: number): RecordChange => ({
      kind: 'escalation',
      obligationKey: first.obligation.key,
      threshold,
      ...first.window,
      extensionId: null,
      mentioned: [],
    });
    const keys = (fired: ReturnType<typeof firedEscalations>) =>
      escalationsDue(evaluation, fired, LONG_AGO).map((escalation) => escalation.key);
    const resume: RecordChange = {
      kind: 'resume',
      pauseId: 'p',
      obligationKey: 'x',
      resumedAt: AWARE,
    };
    expect(keys(firedEscalations([recorded(0.5), resume]))).toContain(first.key);
    expect(keys(firedEscalations([recorded(0.5), recorded(0.75)]))).not.toContain(first.key);
    expect(keys(firedEscalations([recorded(0.9), recorded(0.5)]))).not.toContain(first.key);
  });

  it('does not chase again after a pause and resume move the deadline', () => {
    // No built-in clock is pausable today; a regime may make one so.
    const pausable = BUILTIN_REGIMES.map((regime) =>
      regime.id === 'eu-dora'
        ? {
            ...regime,
            obligations: regime.obligations.map((obligation) => ({
              ...obligation,
              clocks: obligation.clocks.map((clock) => ({ ...clock, pausable: true })),
            })),
          }
        : regime,
    );
    const before = doraInitial(
      escalationsDue(at('2026-11-14T04:50:00.000Z', [major], {}, pausable), new Map(), LONG_AGO),
    );
    expect(before.map((escalation) => escalation.threshold)).toEqual([0.75]);
    const pause: Pause = {
      id: 'p1',
      obligationKey: DORA,
      pausedAt: '2026-11-14T04:55:00.000Z',
      resumedAt: '2026-11-14T05:25:00.000Z',
      reason: 'Law enforcement',
    };
    const after = at('2026-11-14T05:30:00.000Z', [major], { pauses: [pause] }, pausable);
    expect(after.obligations.find((o) => o.key === DORA)?.dueAt).toBe('2026-11-14T06:14:00.000Z');
    expect(doraInitial(escalationsDue(after, firedEscalations(record(before)), LONG_AGO))).toEqual(
      [],
    );
  });

  it('chases afresh once an extension sets a new deadline', () => {
    const before = doraInitial(escalationsDue(at('2026-11-14T04:50:00.000Z'), new Map(), LONG_AGO));
    const extension: Extension = {
      id: 'x1',
      obligationKey: DORA,
      clockId: 'from_classification',
      dueAt: '2026-11-14T06:44:00.000Z',
      grantedAt: '2026-11-14T05:00:00.000Z',
      grantedBy: 'CBI',
      reason: 'Agreed by phone',
    };
    const later = at('2026-11-14T06:00:00.000Z', [major], { extensions: [extension] });
    const due = doraInitial(escalationsDue(later, firedEscalations(record(before)), LONG_AGO));
    expect(due.map((escalation) => escalation.extensionId)).toEqual(['x1']);
    expect(due[0]?.key).toContain('+x1:');
  });

  it('stays quiet about thresholds crossed before Clockwork started watching', () => {
    // Set up at 05:00: 75 % (04:44) passed before, 90 % (05:20) and overdue after.
    const since = '2026-11-14T05:00:00.000Z';
    expect(doraInitial(escalationsDue(at('2026-11-14T05:10:00.000Z'), new Map(), since))).toEqual(
      [],
    );
    expect(
      doraInitial(escalationsDue(at('2026-11-14T05:30:00.000Z'), new Map(), since)).map(
        (escalation) => escalation.threshold,
      ),
    ).toEqual([0.9]);
    expect(
      doraInitial(escalationsDue(at('2026-11-14T05:44:00.000Z'), new Map(), since)).map(
        (escalation) => escalation.threshold,
      ),
    ).toEqual([1]);
  });

  it('chases a clock awaiting its decision once, then again only when it is overdue', () => {
    // GDPR Art. 33 runs 72 h from awareness (01:12) while the DPO assesses (ADR-17).
    const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
    const gdpr = (due: readonly Escalation[]) =>
      due.filter((escalation) => escalation.obligation.key === GDPR);
    // At 90 % elapsed nothing was chased yet: it chases once, at the first threshold.
    const late = gdpr(escalationsDue(at('2026-11-16T22:00:00.000Z', []), new Map(), LONG_AGO));
    expect(late.map((escalation) => escalation.threshold)).toEqual([0.5]);
    const fired = firedEscalations(record(late));
    expect(gdpr(escalationsDue(at('2026-11-16T23:00:00.000Z', []), fired, LONG_AGO))).toEqual([]);
    expect(
      gdpr(escalationsDue(at('2026-11-17T01:30:00.000Z', []), fired, LONG_AGO)).map(
        (escalation) => escalation.threshold,
      ),
    ).toEqual([1]);
  });

  it('chases every threshold again once the decision makes the clock binding', () => {
    const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
    const risk = {
      ...major,
      id: 'd2',
      regimeId: 'eu-gdpr',
      kind: 'data_risk' as const,
      outcome: 'risk',
      decidedAt: '2026-11-16T12:00:00.000Z',
    };
    const before = escalationsDue(at('2026-11-16T12:00:00.000Z', []), new Map(), LONG_AGO).filter(
      (escalation) => escalation.obligation.key === GDPR,
    );
    expect(before.map((escalation) => escalation.threshold)).toEqual([0.5]);
    const after = escalationsDue(
      at('2026-11-16T12:05:00.000Z', [risk]),
      firedEscalations(record(before)),
      LONG_AGO,
    ).filter((escalation) => escalation.obligation.key === GDPR);
    expect(after.map((escalation) => escalation.threshold)).toEqual([0.75]);
  });
});

describe('thresholdCrossedAt', () => {
  it('places a threshold on its window, and the deadline at 1', () => {
    const window = { clockId: 'c', startedAt: AWARE, dueAt: '2026-11-14T05:12:00.000Z' };
    expect(thresholdCrossedAt(window, 0.5)).toBe('2026-11-14T03:12:00.000Z');
    expect(thresholdCrossedAt(window, 1)).toBe('2026-11-14T05:12:00.000Z');
  });
});

describe('nextCrossing', () => {
  it('finds the next threshold or deadline any clock crosses after now', () => {
    // DORA's initial notice runs 01:44 to 05:44: half its time is used at 03:44.
    const now = '2026-11-14T03:00:00.000Z';
    const next = nextCrossing(at(now).obligations, now);
    expect(next).not.toBeNull();
    expect(next && next <= '2026-11-14T03:44:00.000Z').toBe(true);
    expect(next && next > now).toBe(true);
  });

  it('reaches the DORA deadline once every earlier threshold has passed', () => {
    const now = '2026-11-14T05:30:00.000Z';
    const dora = at(now).obligations.filter((o) => o.key === DORA);
    expect(nextCrossing(dora, now)).toBe('2026-11-14T05:44:00.000Z');
  });

  it('has nothing to wait for once every clock is past its deadline or closed', () => {
    const now = '2026-11-20T00:00:00.000Z';
    const dora = at(now).obligations.filter((o) => o.key === DORA);
    expect(nextCrossing(dora, now)).toBeNull();
    expect(nextCrossing([], now)).toBeNull();
  });
});
