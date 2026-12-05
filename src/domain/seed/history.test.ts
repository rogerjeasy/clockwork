import type { Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { foldChanges, type RecordChange } from '../evidence/changes';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import type { ObligationView } from '../obligations/view';
import { nextHistoryChange, pendingFacts, type HistoryPlan, type StoryFact } from './history';

const AWARE = '2026-12-05T10:00:00.000Z';
const AT = AWARE;
const at = (n: number) => new Date(Date.parse(AWARE) + n * 1000).toISOString();

function obligationsOf(changes: readonly RecordChange[], regimes: readonly Regime[]) {
  return evaluate({
    profile: DEMO_PROFILE,
    regimes,
    incident: { awarenessAt: AWARE, ...foldChanges(changes) },
    now: at(changes.length),
  }).obligations;
}

/** Plays a plan to the end, as the seed does, and returns every change it made. */
function play(plan: HistoryPlan, regimes: readonly Regime[] = BUILTIN_REGIMES) {
  const changes: RecordChange[] = [];
  for (let step = 0; step < 60; step += 1) {
    const change = nextHistoryChange({
      obligations: obligationsOf(changes, regimes),
      regimes,
      plan,
      actor: 'acc-app',
      at: at(changes.length + 1),
      basis: () => null,
      newId: () => `id-${String(changes.length)}`,
    });
    if (change === null) return changes;
    changes.push(change);
  }
  throw new Error('the plan never finished');
}

const settled = (obligations: readonly ObligationView[]) =>
  obligations.every((o) => o.state === 'submitted' || o.state === 'not_required');

describe('nextHistoryChange (F12): a believable, finished history', () => {
  it('decides every regime not notifiable for a non-reportable incident, and files nothing', () => {
    const changes = play({ outcomes: {} });
    expect(changes.every((c) => c.kind === 'decision')).toBe(true);
    const decisions = changes.flatMap((c) => (c.kind === 'decision' ? [c.decision] : []));
    expect(decisions.find((d) => d.regimeId === 'eu-dora')?.outcome).toBe('not_major');
    expect(decisions.find((d) => d.regimeId === 'eu-gdpr')?.outcome).toBe('unlikely_risk');
    expect(decisions.find((d) => d.regimeId === 'us-sec-8k')?.outcome).toBe('not_material');
    expect(settled(obligationsOf(changes, BUILTIN_REGIMES))).toBe(true);
  });

  it('reports a DORA major through every DORA report, and closes the rest as not notifiable', () => {
    const changes = play({ outcomes: { 'eu-dora': 'major' } });
    const filed = changes.flatMap((c) => (c.kind === 'submission' ? [c.submission] : []));
    expect(filed.map((s) => s.obligationKey)).toEqual([
      'northwind-payments:eu-dora:initial',
      'northwind-payments:eu-dora:intermediate',
      'northwind-payments:eu-dora:final',
    ]);
    expect(filed[0]).toMatchObject({
      channel: 'portal',
      reference: 'DEMO-0001',
      recordedBy: 'acc-app',
      submittedAt: filed[0]?.recordedAt,
    });
    expect(filed[0]?.unapproved?.reason).toMatch(/demo/i);
    expect(settled(obligationsOf(changes, BUILTIN_REGIMES))).toBe(true);
  });

  it('marks every decision it records as demo data, by the app, with the basis it is given', () => {
    const [first] = play({ outcomes: {} });
    expect(first?.kind).toBe('decision');
    if (first?.kind !== 'decision') return;
    expect(first.rationale).toMatch(/^Demo data/);
    expect(first.decision).toMatchObject({ decidedBy: 'acc-app', decidedAt: at(1) });
    expect(first.decision.entityIds).toHaveLength(1);
  });

  it('passes the basis for the decision on', () => {
    const basis = {
      factsHash: 'f'.repeat(64),
      awarenessAt: AWARE,
      regimeVersion: 'v',
      reviewed: true,
      facts: [],
      assessments: [],
    };
    const change = nextHistoryChange({
      obligations: obligationsOf([], BUILTIN_REGIMES),
      regimes: BUILTIN_REGIMES,
      plan: { outcomes: {} },
      actor: 'acc-app',
      at: at(1),
      basis: () => basis,
      newId: () => 'd',
    });
    expect(change?.kind === 'decision' && change.decision.basis).toEqual(basis);
  });

  it('falls back to the first outcome of a regime that has none not notifiable', () => {
    const dora = BUILTIN_REGIMES.find((r) => r.id === 'eu-dora');
    if (!dora) throw new Error('DORA ships');
    const onlyMajor: Regime = {
      ...dora,
      trigger: { ...dora.trigger, outcomes: dora.trigger.outcomes.filter((o) => o.notifiable) },
    };
    const changes = play({ outcomes: { 'eu-dora': 'no_such_outcome' } }, [onlyMajor]);
    const first = changes[0];
    expect(first?.kind === 'decision' && first.decision.outcome).toBe('major');
  });

  it('sends a notice to a party by email, and asks no approval it does not need', () => {
    const party: ObligationView = {
      ...obligationsOf([], BUILTIN_REGIMES)[0],
      counterpart: { kind: 'party', name: 'Acme Ltd' },
      approvals: [],
      awaitingDecision: false,
      state: 'running',
    } as ObligationView;
    const change = nextHistoryChange({
      obligations: [party],
      regimes: BUILTIN_REGIMES,
      plan: { outcomes: {} },
      actor: 'acc-app',
      at: at(1),
      basis: () => null,
      newId: () => 's',
    });
    expect(change).toMatchObject({ kind: 'submission', submission: { channel: 'email' } });
    expect(change?.kind === 'submission' && change.submission.unapproved).toBeUndefined();
  });

  it('leaves alone an obligation it cannot settle: an unknown regime', () => {
    const stray = {
      ...obligationsOf([], BUILTIN_REGIMES)[0],
      regime: { id: 'gone', version: '1', name: 'Gone', shortName: 'Gone' },
    } as ObligationView;
    const change = nextHistoryChange({
      obligations: [stray],
      regimes: BUILTIN_REGIMES,
      plan: { outcomes: {} },
      actor: 'acc-app',
      at: at(1),
      basis: () => null,
      newId: () => 'x',
    });
    expect(change).toBeNull();
  });
});

describe('pendingFacts (F12)', () => {
  const story: readonly StoryFact[] = [
    { path: 'incident.downtimeHours', entityId: 'northwind-payments', value: 6 },
    { path: 'incident.clientsAffectedPercent', entityId: 'northwind-payments', value: 22 },
  ];

  it('enters each story fact once, by the app, marked as demo data', () => {
    const entered = pendingFacts(story, [], 'acc-app', AT);
    expect(entered).toHaveLength(2);
    expect(entered[0]).toMatchObject({
      kind: 'fact',
      fact: {
        path: 'incident.downtimeHours',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 6 },
        by: 'acc-app',
        at: AT,
      },
    });
    expect(entered[0]?.kind === 'fact' && entered[0].fact.note).toMatch(/^Demo data/);
    const first = entered[0]?.kind === 'fact' ? entered[0].fact : null;
    expect(pendingFacts(story, first ? [first] : [], 'acc-app', AT)).toHaveLength(1);
  });

  it('skips a story fact the vocabulary no longer has', () => {
    expect(
      pendingFacts([{ path: 'incident.gone', entityId: null, value: 1 }], [], 'a', AT),
    ).toEqual([]);
  });
});
