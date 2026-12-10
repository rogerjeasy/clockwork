import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { Submission } from './obligations/records';
import { evaluate, type EvaluateInput, type IncidentRecord } from './evaluate';
import type { Decision } from './obligations/decisions';
import international from '../../rules/golden/international.profile.json';
import { BUILTIN_REGIMES, DEMO_PROFILE, loadProfile } from './rules/builtin';

/** A submission recorded at the time it was made. */
const submitted = (id: string, obligationKey: string, submittedAt: string): Submission => ({
  id,
  obligationKey,
  submittedAt,
  recordedAt: submittedAt,
  recordedBy: 'acc-tomasz',
  channel: 'portal',
  reference: null,
});

const AWARE = '2026-11-14T01:12:00.000Z';
const PAYMENTS = 'northwind-payments';
const DIGITAL = 'northwind-digital';
const HOLDINGS = 'northwind-holdings';

const incident = (overrides: Partial<IncidentRecord> = {}): IncidentRecord => ({
  awarenessAt: AWARE,
  entityIds: null,
  decisions: [],
  submissions: [],
  pauses: [],
  extensions: [],
  manualObligations: [],
  ...overrides,
});

const decide = (
  regimeId: string,
  entityId: string,
  outcome: string,
  decidedAt: string,
): Decision => ({
  id: `${regimeId}-${outcome}`,
  regimeId,
  entityIds: [entityId],
  kind: 'classification',
  outcome,
  decidedAt,
  decidedBy: 'acc-tomasz',
});

function run(
  overrides: Partial<IncidentRecord> = {},
  now = '2026-11-14T02:00:00.000Z',
  profile = DEMO_PROFILE,
  regimes: readonly Regime[] = BUILTIN_REGIMES,
) {
  const input: EvaluateInput = {
    profile,
    regimes,
    incident: incident(overrides),
    now,
  };
  return evaluate(input);
}

const byKey = (result: ReturnType<typeof run>, key: string) => {
  const found = result.obligations.find((obligation) => obligation.key === key);
  if (!found) throw new Error(`No obligation ${key}`);
  return found;
};

const DORA_INITIAL = `${PAYMENTS}:eu-dora:initial`;
const DORA_INITIAL_KEY = DORA_INITIAL;
const DORA_INTERMEDIATE = `${PAYMENTS}:eu-dora:intermediate`;

describe('evaluate: before any decision', () => {
  const result = run();

  it('lists every obligation of every regime that applies to each entity, in profile and rule order', () => {
    expect(result.obligations.map((obligation) => obligation.key)).toEqual([
      `${PAYMENTS}:eu-dora:initial`,
      `${PAYMENTS}:eu-dora:intermediate`,
      `${PAYMENTS}:eu-dora:final`,
      `${PAYMENTS}:eu-gdpr:supervisory_authority`,
      `${PAYMENTS}:eu-gdpr:data_subjects`,
      `${PAYMENTS}:uk-gdpr:supervisory_authority`,
      `${PAYMENTS}:uk-gdpr:data_subjects`,
      `${DIGITAL}:eu-nis2:early_warning`,
      `${DIGITAL}:eu-nis2:notification`,
      `${DIGITAL}:eu-nis2:final`,
      `${DIGITAL}:eu-gdpr:supervisory_authority`,
      `${DIGITAL}:eu-gdpr:data_subjects`,
      `${HOLDINGS}:us-sec-8k:item_1_05`,
    ]);
  });

  it('shows a regime that is not yet in force as upcoming, with no obligations', () => {
    expect(result.upcoming).toEqual([
      {
        regimeId: 'uk-fca-pra',
        name: 'UK FCA and PRA operational incident reporting',
        shortName: 'FCA/PRA',
        effectiveFrom: '2027-03-18',
        entityIds: [PAYMENTS],
        reason: 'not_in_force',
      },
    ]);
  });

  it('runs the DORA 24 h backstop while the classification is pending (design D2)', () => {
    expect(byKey(result, DORA_INITIAL)).toMatchObject({
      state: 'needs_decision',
      awaitingDecision: true,
      timing: 'running',
      startedAt: AWARE,
      dueAt: '2026-11-15T01:12:00.000Z',
      counterpart: {
        kind: 'regulator',
        name: 'Central Bank of Ireland',
        shortName: 'CBI',
        zone: 'Europe/Dublin',
      },
      regime: { id: 'eu-dora', version: '2026.12', shortName: 'DORA' },
      decisionKind: 'classification',
    });
  });

  it('has no due time for a decision-anchored obligation yet', () => {
    expect(byKey(result, `${HOLDINGS}:us-sec-8k:item_1_05`)).toMatchObject({
      state: 'needs_decision',
      timing: null,
      dueAt: null,
    });
  });

  it('goes overdue, still awaiting the decision, when an awareness clock passes undecided', () => {
    const late = run({}, '2026-11-17T02:00:00.000Z');
    expect(byKey(late, `${PAYMENTS}:eu-gdpr:supervisory_authority`)).toMatchObject({
      state: 'overdue',
      awaitingDecision: true,
      counterpart: { kind: 'regulator', shortName: 'DPC' },
    });
  });
});

describe('evaluate: after decisions', () => {
  const major = decide('eu-dora', PAYMENTS, 'major', '2026-11-14T01:44:00.000Z');

  it('starts the 4 h clock on classification and waits for the initial before the intermediate', () => {
    const result = run({ decisions: [major] });
    expect(byKey(result, DORA_INITIAL)).toMatchObject({
      state: 'running',
      awaitingDecision: false,
      decision: major,
      dueAt: '2026-11-14T05:44:00.000Z',
      startedAt: '2026-11-14T01:44:00.000Z',
    });
    expect(byKey(result, DORA_INTERMEDIATE)).toMatchObject({
      state: 'not_started',
      dependsOn: 'initial',
      dueAt: null,
    });
  });

  it('marks every obligation not required when the outcome is not notifiable', () => {
    const result = run({
      decisions: [decide('eu-dora', PAYMENTS, 'not_major', '2026-11-14T01:44:00.000Z')],
    });
    const dora = result.obligations.filter((obligation) => obligation.regime.id === 'eu-dora');
    expect(dora.map((obligation) => obligation.state)).toEqual([
      'not_required',
      'not_required',
      'not_required',
    ]);
  });

  it('keeps a deadline missed before a downgrade visible as overdue', () => {
    const late = decide('eu-dora', PAYMENTS, 'not_major', '2026-11-14T07:00:00.000Z');
    const result = run({ decisions: [major, late] }, '2026-11-14T08:00:00.000Z');
    expect(byKey(result, DORA_INITIAL)).toMatchObject({
      state: 'overdue',
      decision: late,
      missedBeforeDowngrade: '2026-11-14T05:44:00.000Z',
      // The window shown is the one that was missed, never the current backstop.
      startedAt: '2026-11-14T01:44:00.000Z',
      dueAt: '2026-11-14T05:44:00.000Z',
      escalation: {
        crossed: [],
        window: {
          clockId: 'from_classification',
          startedAt: '2026-11-14T01:44:00.000Z',
          dueAt: '2026-11-14T05:44:00.000Z',
        },
      },
    });
    // The intermediate had no deadline yet, so the downgrade simply clears it.
    expect(byKey(result, DORA_INTERMEDIATE)).toMatchObject({
      state: 'not_required',
      missedBeforeDowngrade: null,
    });
  });

  it('clears an obligation downgraded before its deadline', () => {
    const early = decide('eu-dora', PAYMENTS, 'not_major', '2026-11-14T03:00:00.000Z');
    expect(
      byKey(run({ decisions: [major, early] }, '2026-11-14T08:00:00.000Z'), DORA_INITIAL),
    ).toMatchObject({
      state: 'not_required',
      missedBeforeDowngrade: null,
    });
  });

  it('does not treat a deadline met before the downgrade as missed', () => {
    const late = decide('eu-dora', PAYMENTS, 'not_major', '2026-11-14T07:00:00.000Z');
    const submissions = [submitted('s1', DORA_INITIAL, '2026-11-14T05:00:00.000Z')];
    expect(
      byKey(
        run({ decisions: [major, late], submissions }, '2026-11-14T08:00:00.000Z'),
        DORA_INITIAL,
      ).state,
    ).toBe('submitted');
  });

  it('closes a submitted obligation and starts the one that depends on it', () => {
    const result = run({
      decisions: [major],
      submissions: [submitted('s1', DORA_INITIAL, '2026-11-14T02:41:00.000Z')],
    });
    expect(byKey(result, DORA_INITIAL).state).toBe('submitted');
    expect(byKey(result, DORA_INTERMEDIATE)).toMatchObject({
      state: 'running',
      dueAt: '2026-11-17T02:41:00.000Z',
      dependsOn: null,
    });
  });

  it('anchors a dependant on the earliest of several submissions, the earlier deadline', () => {
    const result = run({
      decisions: [major],
      submissions: [
        submitted('s2', DORA_INITIAL, '2026-11-14T03:30:00.000Z'),
        submitted('s1', DORA_INITIAL, '2026-11-14T02:41:00.000Z'),
      ],
    });
    expect(byKey(result, DORA_INTERMEDIATE).dueAt).toBe('2026-11-17T02:41:00.000Z');
  });

  it('anchors the DORA final report on the latest updated intermediate report (CDR 2025/301 Art. 5(1)(c))', () => {
    const result = run({
      decisions: [major],
      submissions: [
        submitted('s1', DORA_INITIAL, '2026-11-14T02:41:00.000Z'),
        submitted('s2', DORA_INTERMEDIATE, '2026-11-16T10:00:00.000Z'),
        submitted('s3', DORA_INTERMEDIATE, '2026-11-20T10:00:00.000Z'),
      ],
    });
    expect(byKey(result, `${PAYMENTS}:eu-dora:final`).dueAt).toBe('2026-12-20T10:00:00.000Z');
  });

  it('gives a soft clock a target instead of a deadline', () => {
    const highRisk = {
      ...decide('eu-gdpr', PAYMENTS, 'high_risk', '2026-11-14T01:50:00.000Z'),
      kind: 'data_risk' as const,
    };
    expect(
      byKey(run({ decisions: [highRisk] }), `${PAYMENTS}:eu-gdpr:data_subjects`),
    ).toMatchObject({
      state: 'target',
      mode: 'soft',
      counterpart: { kind: 'party', name: 'Affected data subjects' },
      escalation: { crossed: [] },
    });
  });

  it('reports the escalation thresholds crossed so far', () => {
    expect(
      byKey(run({ decisions: [major] }, '2026-11-14T04:50:00.000Z'), DORA_INITIAL),
    ).toMatchObject({
      state: 'due_soon',
      escalation: { thresholds: [0.5, 0.75, 0.9], crossed: [0.5, 0.75] },
    });
  });
});

describe('evaluate: a stated event time (ADR-42)', () => {
  const profile = loadProfile(international);
  const REPORT = 'harbour-retail:au-ransomware:payment_report';
  const paid = (id: string, decidedAt: string, occurredAt: string): Decision => ({
    ...decide('au-ransomware', 'harbour-retail', 'payment_made', decidedAt),
    id,
    occurredAt,
  });

  it('names the stated time the clock runs from, not the latest one stated', () => {
    const decisions = [
      paid('d1', '2026-11-19T01:00:00.000Z', '2026-11-18T23:00:00.000Z'),
      paid('d2', '2026-11-19T02:00:00.000Z', '2026-11-19T00:30:00.000Z'),
    ];
    const report = byKey(run({ decisions }, '2026-11-19T03:00:00.000Z', profile), REPORT);
    expect(report).toMatchObject({
      decision: { id: 'd2', occurredAt: '2026-11-19T00:30:00.000Z' },
      statedAt: '2026-11-18T23:00:00.000Z',
      dueAt: '2026-11-21T23:00:00.000Z',
    });
  });

  it('names no stated time for a decision that states none', () => {
    const major = decide('eu-dora', PAYMENTS, 'major', '2026-11-14T01:44:00.000Z');
    expect(byKey(run({ decisions: [major] }), DORA_INITIAL)).not.toHaveProperty('statedAt');
  });
});

describe('evaluate: closed-day relief (CDR (EU) 2025/301 Art. 5(4)-(5))', () => {
  // Classified late on Friday 13 Nov 2026, so the 4 h deadline falls on Saturday.
  const friday = decide('eu-dora', PAYMENTS, 'major', '2026-11-13T22:30:00.000Z');
  const overrides = { awarenessAt: '2026-11-13T22:00:00.000Z', decisions: [friday] };

  it('lets a payment institution meet a Saturday deadline by noon on Monday', () => {
    expect(byKey(run(overrides, '2026-11-13T23:00:00.000Z'), DORA_INITIAL)).toMatchObject({
      dueAt: '2026-11-14T02:30:00.000Z',
      relief: {
        latestAt: '2026-11-16T12:00:00.000Z',
        citation: { ref: 'CDR (EU) 2025/301 Art. 5(4)-(5)' },
      },
    });
  });

  it('gives no relief once an extension has replaced the deadline', () => {
    const extension = {
      id: 'x1',
      obligationKey: DORA_INITIAL,
      clockId: null,
      dueAt: '2026-11-14T10:00:00.000Z',
      grantedAt: '2026-11-13T23:00:00.000Z',
      grantedBy: 'acc-priya',
      reason: 'Granted by the CBI',
    };
    expect(
      byKey(
        run({ ...overrides, extensions: [extension] }, '2026-11-13T23:30:00.000Z'),
        DORA_INITIAL,
      ).relief,
    ).toBeNull();
  });

  it('gives no relief to a credit institution for the initial notification', () => {
    const [payments, ...others] = DEMO_PROFILE.entities;
    if (!payments) throw new Error('profile has no entities');
    const bank: EntityProfile = {
      ...DEMO_PROFILE,
      entities: [
        { ...payments, sectorTags: [...payments.sectorTags, 'credit_institution'] },
        ...others,
      ],
    };
    expect(byKey(run(overrides, '2026-11-13T23:00:00.000Z', bank), DORA_INITIAL).relief).toBeNull();
  });
});

describe('evaluate: pauses, extensions and manual obligations', () => {
  const material = {
    ...decide('us-sec-8k', HOLDINGS, 'material', '2026-11-25T15:00:00.000Z'),
    kind: 'materiality' as const,
  };
  const SEC = `${HOLDINGS}:us-sec-8k:item_1_05`;
  const base = { awarenessAt: '2026-11-25T14:00:00.000Z', decisions: [material] };

  it('replaces the due time with a granted extension and keeps the record', () => {
    const extension = {
      id: 'x1',
      obligationKey: SEC,
      clockId: null,
      dueAt: '2027-01-01T22:30:00.000Z',
      grantedAt: '2026-11-30T15:00:00.000Z',
      grantedBy: 'acc-priya',
      reason: 'Attorney General delay, Item 1.05(c)',
    };
    const result = byKey(
      run({ ...base, extensions: [extension] }, '2026-12-01T15:00:00.000Z'),
      SEC,
    );
    expect(result).toMatchObject({
      state: 'running',
      dueAt: '2027-01-01T22:30:00.000Z',
      relief: null,
    });
    expect(result.adjustments.extension).toEqual(extension);
  });

  it('uses the most recently granted extension when there are several', () => {
    const extend = (id: string, dueAt: string, grantedAt: string) => ({
      id,
      obligationKey: SEC,
      clockId: null,
      dueAt,
      grantedAt,
      grantedBy: 'acc-priya',
      reason: 'Attorney General delay',
    });
    const extensions = [
      extend('x2', '2027-01-31T22:30:00.000Z', '2026-12-20T15:00:00.000Z'),
      extend('x1', '2027-01-01T22:30:00.000Z', '2026-11-30T15:00:00.000Z'),
    ];
    expect(byKey(run({ ...base, extensions }, '2026-12-21T15:00:00.000Z'), SEC).dueAt).toBe(
      '2027-01-31T22:30:00.000Z',
    );
  });

  // A regime variant whose clock may be paused, as HIPAA's law-enforcement delay will be.
  const pausable = BUILTIN_REGIMES.map((regime) =>
    regime.id === 'us-sec-8k'
      ? {
          ...regime,
          obligations: regime.obligations.map((obligation) => ({
            ...obligation,
            clocks: obligation.clocks.map((clock) => ({ ...clock, pausable: true })),
          })),
        }
      : regime,
  );
  const pause = (id: string, pausedAt: string, resumedAt: string | null) => ({
    id,
    obligationKey: SEC,
    pausedAt,
    resumedAt,
    reason: 'Law-enforcement request',
  });
  const finished = pause('p1', '2026-11-26T15:00:00.000Z', '2026-11-27T15:00:00.000Z');

  it('adds finished pauses of a pausable clock to its due time', () => {
    const result = byKey(
      run({ ...base, pauses: [finished] }, '2026-11-28T15:00:00.000Z', DEMO_PROFILE, pausable),
      SEC,
    );
    expect(result).toMatchObject({
      state: 'running',
      pausable: true,
      dueAt: '2026-12-03T22:30:00.000Z',
      adjustments: { pausedMs: 86_400_000 },
    });
  });

  it('drops an extension once a different clock governs the obligation', () => {
    // Extended while only the 24 h backstop ran; classification then makes the 4 h clock govern.
    const extension = {
      id: 'x1',
      obligationKey: DORA_INITIAL_KEY,
      clockId: 'from_awareness',
      dueAt: '2026-11-16T01:12:00.000Z',
      grantedAt: '2026-11-14T02:00:00.000Z',
      grantedBy: 'CBI',
      reason: 'Regulator agreed',
    };
    const major = decide('eu-dora', 'northwind-payments', 'major', '2026-11-14T03:00:00.000Z');
    const result = run(
      { awarenessAt: '2026-11-14T01:12:00.000Z', decisions: [major], extensions: [extension] },
      '2026-11-14T03:30:00.000Z',
    );
    expect(byKey(result, DORA_INITIAL_KEY)).toMatchObject({
      dueAt: '2026-11-14T07:00:00.000Z',
      adjustments: { extension: null },
    });
  });

  it('freezes a pausable clock while a pause lasts', () => {
    const active = pause('p2', '2026-11-30T15:00:00.000Z', null);
    const result = byKey(
      run(
        { ...base, pauses: [finished, active] },
        '2026-12-10T15:00:00.000Z',
        DEMO_PROFILE,
        pausable,
      ),
      SEC,
    );
    expect(result).toMatchObject({
      state: 'paused',
      escalation: { crossed: [] },
      adjustments: { activePause: active },
    });
  });

  it('never lets a pause started after the deadline hide that it is overdue', () => {
    const late = pause('p2', '2026-12-04T15:00:00.000Z', null);
    const result = byKey(
      run({ ...base, pauses: [late] }, '2026-12-05T15:00:00.000Z', DEMO_PROFILE, pausable),
      SEC,
    );
    expect(result.state).toBe('overdue');
  });

  it('ignores pauses on a clock the rule does not mark pausable', () => {
    const active = pause('p2', '2026-11-30T15:00:00.000Z', null);
    const result = byKey(
      run({ ...base, pauses: [finished, active] }, '2026-12-03T15:00:00.000Z'),
      SEC,
    );
    expect(result).toMatchObject({
      state: 'overdue',
      dueAt: '2026-12-02T22:30:00.000Z',
      adjustments: { pausedMs: 0, activePause: null },
    });
  });

  it('tracks a hand-added obligation like any other', () => {
    const manual = {
      id: 'm1',
      label: 'Notify Acme Ltd under contract C-2041',
      counterpart: 'Acme Ltd',
      dueAt: '2026-11-15T01:12:00.000Z',
      ownerAccount: 'acc-jlee',
      createdAt: '2026-11-14T01:30:00.000Z',
      createdBy: 'acc-tomasz',
    };
    const result = byKey(run({ manualObligations: [manual] }), 'manual:m1');
    expect(result).toMatchObject({
      entityId: null,
      regime: { id: 'manual', shortName: 'Manual' },
      label: 'Notify Acme Ltd under contract C-2041',
      counterpart: { kind: 'party', name: 'Acme Ltd' },
      ownerAccount: 'acc-jlee',
      state: 'running',
      source: { kind: 'manual', createdBy: 'acc-tomasz', createdAt: '2026-11-14T01:30:00.000Z' },
      clocks: [],
    });
  });

  it('marks a submitted manual obligation as submitted', () => {
    const manual = {
      id: 'm1',
      label: 'Notify Acme Ltd',
      counterpart: 'Acme Ltd',
      dueAt: '2026-11-15T01:12:00.000Z',
      ownerAccount: null,
      createdAt: '2026-11-14T01:30:00.000Z',
      createdBy: 'acc-tomasz',
    };
    const submissions = [submitted('s1', 'manual:m1', '2026-11-14T01:40:00.000Z')];
    expect(byKey(run({ manualObligations: [manual], submissions }), 'manual:m1').state).toBe(
      'submitted',
    );
  });
});

describe('evaluate: fail closed on decisions the regime does not define', () => {
  it('ignores an outcome the regime does not define, keeping the backstop running', () => {
    const typo = decide('eu-dora', PAYMENTS, 'Major', '2026-11-14T01:44:00.000Z');
    expect(byKey(run({ decisions: [typo] }), DORA_INITIAL)).toMatchObject({
      state: 'needs_decision',
      dueAt: '2026-11-15T01:12:00.000Z',
      decision: null,
    });
  });

  it('ignores a decision of the wrong kind for the regime', () => {
    const wrongKind = {
      ...decide('eu-dora', PAYMENTS, 'major', '2026-11-14T01:44:00.000Z'),
      kind: 'materiality' as const,
    };
    expect(byKey(run({ decisions: [wrongKind] }), DORA_INITIAL).state).toBe('needs_decision');
  });
});

describe('evaluate: escalation windows', () => {
  it('names the window the thresholds belong to, so a new governing clock is chased afresh', () => {
    const before = byKey(run({}, '2026-11-14T14:00:00.000Z'), DORA_INITIAL);
    expect(before.escalation).toMatchObject({
      crossed: [0.5],
      window: { clockId: 'from_awareness', startedAt: AWARE, dueAt: '2026-11-15T01:12:00.000Z' },
    });
    const major = decide('eu-dora', PAYMENTS, 'major', '2026-11-14T14:30:00.000Z');
    const after = byKey(run({ decisions: [major] }, '2026-11-14T16:40:00.000Z'), DORA_INITIAL);
    expect(after.escalation).toMatchObject({
      crossed: [0.5],
      window: {
        clockId: 'from_classification',
        startedAt: '2026-11-14T14:30:00.000Z',
        dueAt: '2026-11-14T18:30:00.000Z',
      },
    });
  });

  it('has no window while no clock can run', () => {
    expect(byKey(run(), `${HOLDINGS}:us-sec-8k:item_1_05`).escalation.window).toBeNull();
  });
});

describe('evaluate: effective dates', () => {
  it("compares effective dates in the entity's zone, east of UTC included", () => {
    const [payments, ...others] = DEMO_PROFILE.entities;
    if (!payments) throw new Error('profile has no entities');
    const berlin: EntityProfile = {
      ...DEMO_PROFILE,
      entities: [{ ...payments, zone: 'Europe/Berlin' }, ...others],
    };
    const regimes = BUILTIN_REGIMES.map((regime) =>
      regime.id === 'eu-dora' ? { ...regime, effective_from: '2026-11-14' } : regime,
    );
    // 23:30 UTC on 13 Nov is already 00:30 on 14 Nov in Berlin.
    const result = run(
      { awarenessAt: '2026-11-13T23:30:00.000Z' },
      '2026-11-14T00:00:00.000Z',
      berlin,
      regimes,
    );
    expect(result.obligations.some((obligation) => obligation.key === DORA_INITIAL)).toBe(true);
  });

  it('keeps an in-force regime with no modelled obligations visible instead of silent', () => {
    const result = run({ awarenessAt: '2027-04-01T09:00:00.000Z' }, '2027-04-01T10:00:00.000Z');
    expect(result.upcoming).toEqual([
      expect.objectContaining({
        regimeId: 'uk-fca-pra',
        reason: 'not_modelled',
        entityIds: [PAYMENTS],
      }),
    ]);
  });
});

describe('evaluate: scope', () => {
  it('evaluates only the entities chosen for the incident', () => {
    const result = run({ entityIds: [HOLDINGS] });
    expect(result.obligations.map((obligation) => obligation.key)).toEqual([
      `${HOLDINGS}:us-sec-8k:item_1_05`,
    ]);
    expect(result.upcoming).toEqual([]);
  });

  it('flags a regulator missing from the profile instead of dropping the obligation', () => {
    const [payments, ...others] = DEMO_PROFILE.entities;
    if (!payments) throw new Error('profile has no entities');
    const regulators = Object.fromEntries(
      Object.entries(payments.regulators).filter(([name]) => name !== 'dora'),
    );
    const profile: EntityProfile = {
      ...DEMO_PROFILE,
      entities: [{ ...payments, regulators }, ...others],
    };
    expect(byKey(run({}, undefined, profile), DORA_INITIAL).counterpart).toEqual({
      kind: 'missing_regulator',
      regulator: 'dora',
    });
  });

  it('ignores a regime whose period ended before the incident', () => {
    const regimes = BUILTIN_REGIMES.map((regime) =>
      regime.id === 'us-sec-8k' ? { ...regime, effective_to: '2026-01-01' } : regime,
    );
    const result = evaluate({ profile: DEMO_PROFILE, regimes, incident: incident(), now: AWARE });
    expect(result.obligations.some((obligation) => obligation.regime.id === 'us-sec-8k')).toBe(
      false,
    );
  });
});
