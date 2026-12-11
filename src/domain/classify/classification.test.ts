import { createHash } from 'node:crypto';
import type { Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { IncidentRecord } from '../evaluate';
import { resolveImpact } from '../impact/resolve';
import international from '../../../rules/golden/international.profile.json';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE, loadProfile } from '../rules/builtin';
import { classify, previewDecision } from './classification';

const AWARENESS = '2026-11-14T01:12:00.000Z';
const NOW = '2026-11-14T01:44:00.000Z';

const impact = (serviceIds: string[]) =>
  resolveImpact({
    catalogue: DEMO_CATALOGUE,
    profile: DEMO_PROFILE,
    regimes: BUILTIN_REGIMES,
    awarenessAt: AWARENESS,
    affected:
      serviceIds.length === 0
        ? null
        : { services: serviceIds.map((id) => ({ id, name: id })), by: 'acc-tomasz', at: AWARENESS },
    organizations: { status: 'read', organizations: [] },
  });

const run = (serviceIds: string[], entered: Parameters<typeof classify>[0]['entered'] = []) =>
  classify({
    profile: DEMO_PROFILE,
    regimes: BUILTIN_REGIMES,
    impact: impact(serviceIds),
    awarenessAt: AWARENESS,
    resolvedAt: null,
    now: NOW,
    entered,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
  });

const pairs = (result: ReturnType<typeof run>) =>
  result.regimes.flatMap((regime) =>
    regime.entities.map(
      ({ entity, assessment }) => `${regime.regime.id}:${entity.id}:${assessment.verdict}`,
    ),
  );

describe('classify (F2)', () => {
  it('assesses each in-force regime with a checklist for each affected entity it applies to', () => {
    expect(pairs(run(['auth-gateway', 'card-vault']))).toEqual([
      'eu-dora:northwind-payments:unknown',
      'eu-nis2:northwind-digital:unknown',
      'eu-gdpr:northwind-payments:judgement',
      'eu-gdpr:northwind-digital:judgement',
      'uk-gdpr:northwind-payments:judgement',
      'us-sec-8k:northwind-holdings:judgement',
    ]);
  });

  it('narrows to the entities a service affects, and their parents', () => {
    expect(pairs(run(['reporting'])).map((pair) => pair.split(':').slice(0, 2).join(':'))).toEqual([
      'eu-dora:northwind-payments',
      'eu-gdpr:northwind-payments',
      'uk-gdpr:northwind-payments',
      'us-sec-8k:northwind-holdings',
    ]);
  });

  it('assesses every entity while no services are recorded (ADR-12)', () => {
    expect(run([]).regimes.map((regime) => regime.regime.id)).toEqual([
      'eu-dora',
      'eu-nis2',
      'eu-gdpr',
      'uk-gdpr',
      'us-sec-8k',
    ]);
  });

  it('collects the facts the checklists read once each, incident facts once, entity facts per entity', () => {
    const facts = run(['auth-gateway', 'card-vault']).facts;
    const keys = facts.map((fact) => `${fact.entityId ?? '-'}|${fact.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('-|incident.unauthorisedAccess');
    expect(keys).toContain('northwind-payments|incident.criticalServicesAffected');
    // NIS2 asks Northwind Digital, a managed service provider, the Art. 10 questions,
    // and not the Art. 23(3) ones that are for other entity types.
    expect(keys).toContain('northwind-digital|incident.serviceUnavailableMinutes');
    expect(keys).not.toContain('northwind-digital|incident.severeOperationalDisruption');
  });

  it('asks for the apparent root cause where a regime counts recurring incidents (ADR-54)', () => {
    const keys = (regimes: readonly Regime[]) =>
      classify({
        profile: DEMO_PROFILE,
        regimes,
        impact: impact(['auth-gateway', 'card-vault']),
        awarenessAt: AWARENESS,
        resolvedAt: null,
        now: NOW,
        entered: [],
        sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
      }).facts.map((fact) => `${fact.entityId ?? '-'}|${fact.path}`);
    expect(keys(BUILTIN_REGIMES)).toContain('-|incident.apparentRootCause');
    const once = BUILTIN_REGIMES.map((regime) => ({
      ...regime,
      trigger: { ...regime.trigger, recurring: undefined },
    }));
    expect(keys(once)).not.toContain('-|incident.apparentRootCause');
  });

  it('never asks for an entity fact: those come from the entity profile', () => {
    const dora = BUILTIN_REGIMES.find((regime) => regime.id === 'eu-dora');
    const checklist = dora?.trigger.checklist;
    const first = checklist?.tests[0];
    if (!dora || !checklist || !first) throw new Error('DORA has a checklist');
    const sized: Regime = {
      ...dora,
      trigger: {
        ...dora.trigger,
        checklist: {
          ...checklist,
          tests: [
            ...checklist.tests,
            {
              ...first,
              id: 'large_entity',
              when: { fact: 'entity.annualTurnoverEur', op: 'gte', value: 1_000_000 },
            },
          ],
        },
      },
    };
    const facts = classify({
      profile: DEMO_PROFILE,
      regimes: [sized],
      impact: impact(['auth-gateway', 'card-vault']),
      awarenessAt: AWARENESS,
      resolvedAt: null,
      now: NOW,
      entered: [],
      sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    }).facts;
    expect(facts.map((fact) => fact.path)).not.toContain('entity.annualTurnoverEur');
  });

  it('turns DORA major once the facts a person enters meet the rule', () => {
    const result = run(
      ['auth-gateway', 'card-vault'],
      [
        {
          path: 'incident.downtimeHours',
          entityId: 'northwind-payments',
          entry: { kind: 'value', value: 3 },
          note: null,
          by: 'acc-tomasz',
          at: NOW,
        },
      ],
    );
    const dora = result.regimes.find((regime) => regime.regime.id === 'eu-dora');
    expect(dora?.entities[0]?.assessment).toMatchObject({
      verdict: 'met',
      suggestedOutcome: 'major',
    });
  });

  it('assesses every entity when nothing at all is known of the impact', () => {
    const result = classify({
      profile: DEMO_PROFILE,
      regimes: BUILTIN_REGIMES,
      impact: null,
      awarenessAt: AWARENESS,
      resolvedAt: null,
      now: NOW,
      entered: [],
      sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    });
    expect(result.regimes).toHaveLength(5);
  });

  it('hashes the facts it assessed', () => {
    expect(run(['auth-gateway']).factsHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('previewDecision (F2 D11)', () => {
  const incident: IncidentRecord = {
    awarenessAt: AWARENESS,
    entityIds: null,
    decisions: [],
    submissions: [],
    pauses: [],
    extensions: [],
    manualObligations: [],
  };

  it('lists the clocks a notifiable outcome would start, with their due times', () => {
    const starts = previewDecision(
      { profile: DEMO_PROFILE, regimes: BUILTIN_REGIMES, incident, now: NOW },
      { regimeId: 'eu-dora', outcome: 'major', entityIds: ['northwind-payments'], decidedAt: NOW },
    );
    expect(starts).toEqual([
      {
        obligationKey: 'northwind-payments:eu-dora:initial',
        entityId: 'northwind-payments',
        label: 'Initial notification',
        counterpart: 'Central Bank of Ireland',
        dueAt: '2026-11-14T05:44:00.000Z',
      },
    ]);
  });

  describe('for a regime that counts from a stated time (ADR-42)', () => {
    const profile = loadProfile(international);
    const ransomware = BUILTIN_REGIMES.find((regime) => regime.id === 'au-ransomware')!;
    const preview = (regimes: readonly Regime[]) =>
      previewDecision(
        { profile, regimes, incident, now: NOW },
        {
          regimeId: 'au-ransomware',
          outcome: 'payment_made',
          entityIds: ['harbour-retail'],
          decidedAt: NOW,
        },
      );

    it('says the clock runs from the time stated, with its length in hours', () => {
      expect(preview(BUILTIN_REGIMES)).toEqual([
        expect.objectContaining({
          obligationKey: 'harbour-retail:au-ransomware:payment_report',
          // The latest the deadline can be: a payment is never after now.
          dueAt: '2026-11-17T01:44:00.000Z',
          stated: { hours: 72 },
        }),
      ]);
    });

    it('gives no length in hours for a clock counted in days', () => {
      const inDays: Regime = {
        ...ransomware,
        obligations: ransomware.obligations.map((obligation) => ({
          ...obligation,
          clocks: obligation.clocks.map((clock) => ({
            ...clock,
            duration: { amount: 3, unit: 'calendar_days' as const },
          })),
        })),
      };
      expect(preview([inDays])[0]?.stated).toEqual({ hours: null });
    });
  });

  it('starts nothing for an outcome that is not notifiable', () => {
    expect(
      previewDecision(
        { profile: DEMO_PROFILE, regimes: BUILTIN_REGIMES, incident, now: NOW },
        {
          regimeId: 'eu-dora',
          outcome: 'not_major',
          entityIds: ['northwind-payments'],
          decidedAt: NOW,
        },
      ),
    ).toEqual([]);
  });

  it('previews a data-risk decision with its own kind, starting the GDPR clock', () => {
    const starts = previewDecision(
      { profile: DEMO_PROFILE, regimes: BUILTIN_REGIMES, incident, now: NOW },
      { regimeId: 'eu-gdpr', outcome: 'risk', entityIds: ['northwind-payments'], decidedAt: NOW },
    );
    expect(starts.map((start) => start.label)).toEqual(['Supervisory authority notification']);
  });

  it('starts nothing for a regime it does not know', () => {
    expect(
      previewDecision(
        { profile: DEMO_PROFILE, regimes: BUILTIN_REGIMES, incident, now: NOW },
        { regimeId: 'xx', outcome: 'major', entityIds: [], decidedAt: NOW },
      ),
    ).toEqual([]);
  });

  it('names the regulator key when the profile does not say who the regulator is', () => {
    const profile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-payments' ? { ...entity, regulators: {} } : entity,
      ),
    };
    const starts = previewDecision(
      { profile, regimes: BUILTIN_REGIMES, incident, now: NOW },
      { regimeId: 'eu-dora', outcome: 'major', entityIds: ['northwind-payments'], decidedAt: NOW },
    );
    expect(starts.map((start) => start.counterpart)).toEqual(['dora']);
  });
});
