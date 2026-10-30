import type { Checklist, FactPath, Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES } from '../rules/builtin';
import type { FactValues } from '../rules/predicate';
import { assess, type Assessment } from './assess';

// Golden tests of the checklists Clockwork ships, at every threshold
// boundary the primary texts set (F2 design §3, goal 2). The comparisons
// follow the texts' own words: "higher than" is strict, "two or more" is not.

function checklistOf(id: string): Checklist {
  const regime: Regime | undefined = BUILTIN_REGIMES.find((candidate) => candidate.id === id);
  if (!regime?.trigger.checklist) throw new Error(`${id} ships a checklist`);
  return regime.trigger.checklist;
}

const run = (id: string, entity: FactValues, facts: FactValues, lowerBounds: FactPath[] = []) =>
  assess(checklistOf(id), { entity, facts, lowerBounds: new Set(lowerBounds) });
const status = (result: Assessment, test: string) =>
  result.tests.find((candidate) => candidate.id === test)?.status;

describe('DORA: CDR (EU) 2024/1772', () => {
  const PI = { 'entity.sectorTags': ['payment_institution'] };
  const gate = { 'incident.criticalServicesAffected': true, 'incident.unauthorisedAccess': 'none' };
  const dora = (facts: FactValues) => run('eu-dora', PI, { ...gate, ...facts });

  it.each([
    ['clients', 'incident.clientsAffectedPercent', 10, 10.01],
    ['clients', 'incident.clientsAffected', 100_000, 100_001],
    ['clients', 'incident.counterpartiesAffectedPercent', 30, 30.01],
    ['clients', 'incident.transactionsAffectedPercent', 10, 10.01],
    ['clients', 'incident.transactionValueAffectedPercent', 10, 10.01],
    ['duration', 'incident.durationHours', 24, 24.01],
    ['duration', 'incident.downtimeHours', 2, 2.01],
    ['economic', 'incident.economicImpactEur', 100_000, 100_000.01],
  ] as const)(
    '%s: %s is not met at %d and met above it (Art. 9, "higher than")',
    (test, fact, at, above) => {
      expect(status(dora({ [fact]: at }), test)).not.toBe('met');
      expect(status(dora({ [fact]: above }), test)).toBe('met');
    },
  );

  it('meets geography at two Member States, not one (Art. 9(4), "two or more")', () => {
    expect(status(dora({ 'incident.memberStatesAffected': 1 }), 'geography')).toBe('not_met');
    expect(status(dora({ 'incident.memberStatesAffected': 2 }), 'geography')).toBe('met');
  });

  it('is major with critical services and two thresholds (Art. 8(1)(b))', () => {
    const result = dora({ 'incident.memberStatesAffected': 5, 'incident.downtimeHours': 3 });
    expect(result.verdict).toBe('met');
    expect(result.suggestedOutcome).toBe('major');
  });

  it('is major with critical services and malicious access alone (Art. 8(1)(a))', () => {
    expect(
      dora({ 'incident.unauthorisedAccess': 'confirmed', 'incident.maliciousIntent': 'confirmed' })
        .verdict,
    ).toBe('met');
  });

  it('counts malicious access as affecting critical services (Art. 6(c), Recital 10)', () => {
    const result = run('eu-dora', PI, {
      'incident.criticalServicesAffected': false,
      'incident.unauthorisedAccess': 'confirmed',
      'incident.maliciousIntent': 'confirmed',
    });
    expect(result.verdict).toBe('met');
  });

  it('leaves the malicious-access limb open while malice is only suspected (review)', () => {
    const result = dora({
      'incident.unauthorisedAccess': 'confirmed',
      'incident.maliciousIntent': 'suspected',
    });
    expect(status(result, 'malicious_access')).toBe('unknown');
    expect(result.verdict).toBe('unknown');
  });

  it('is not major without critical services, whatever the thresholds', () => {
    const result = run('eu-dora', PI, {
      'incident.criticalServicesAffected': false,
      'incident.supervisedServicesAffected': false,
      'incident.unauthorisedAccess': 'none',
      'incident.memberStatesAffected': 9,
      'incident.economicImpactEur': 9_000_000,
    });
    expect(result.verdict).toBe('not_met');
    expect(result.suggestedOutcome).toBe('not_major');
  });

  it('needs data losses to harm business objectives to count (Art. 9(5)(a))', () => {
    expect(
      status(
        dora({ 'incident.dataImpact': ['availability'], 'incident.dataImpactAdverse': false }),
        'data_losses',
      ),
    ).toBe('not_met');
    expect(
      status(
        dora({ 'incident.dataImpact': ['availability'], 'incident.dataImpactAdverse': true }),
        'data_losses',
      ),
    ).toBe('met');
  });

  it('meets reputation on any one of Art. 2(1)(a) to (d)', () => {
    expect(status(dora({ 'incident.reputationalImpact': ['complaints'] }), 'reputation')).toBe(
      'met',
    );
  });

  it('asks for the full count when derived member states are only a lower bound (D17)', () => {
    const result = run(
      'eu-dora',
      PI,
      { ...gate, 'incident.memberStatesAffected': 1, 'incident.downtimeHours': 3 },
      ['incident.memberStatesAffected'],
    );
    expect(status(result, 'geography')).toBe('unknown');
    expect(result.missingFacts).toContain('incident.memberStatesAffected');
  });
});

describe('NIS2: Directive (EU) 2022/2555 and Implementing Regulation (EU) 2024/2690', () => {
  const MSP = { 'entity.sectorTags': ['nis2_essential', 'managed_service_provider'] };
  const OTHER = { 'entity.sectorTags': ['nis2_essential'] };

  it.each([
    [
      'msp_unavailable',
      { 'incident.serviceUnavailableMinutes': 30 },
      { 'incident.serviceUnavailableMinutes': 31 },
    ],
    [
      'ir_loss',
      { 'incident.directFinancialLossEur': 500_000 },
      { 'incident.directFinancialLossEur': 500_001 },
    ],
    [
      'ir_loss',
      { 'incident.directFinancialLossPercentOfTurnover': 5 },
      { 'incident.directFinancialLossPercentOfTurnover': 5.1 },
    ],
  ] as const)('%s is not met at the threshold and met above it', (test, at, above) => {
    expect(status(run('eu-nis2', MSP, at), test)).not.toBe('met');
    expect(status(run('eu-nis2', MSP, above), test)).toBe('met');
  });

  it('needs limited availability above 5 % or 1 million users for more than an hour (Art. 10(b))', () => {
    const limited = (facts: FactValues) => status(run('eu-nis2', MSP, facts), 'msp_limited');
    expect(
      limited({ 'incident.usersLimitedPercent': 6, 'incident.limitedAvailabilityHours': 1 }),
    ).toBe('not_met');
    expect(
      limited({ 'incident.usersLimitedPercent': 6, 'incident.limitedAvailabilityHours': 1.5 }),
    ).toBe('met');
    expect(
      limited({
        'incident.usersLimited': 1_000_001,
        'incident.usersLimitedPercent': 1,
        'incident.limitedAvailabilityHours': 2,
      }),
    ).toBe('met');
    expect(
      limited({
        'incident.usersLimited': 1_000_000,
        'incident.usersLimitedPercent': 5,
        'incident.limitedAvailabilityHours': 2,
      }),
    ).toBe('not_met');
  });

  it('counts successful, suspectedly malicious access with capacity for severe disruption (Art. 3(1)(e))', () => {
    const access = (facts: FactValues) =>
      status(
        run('eu-nis2', MSP, {
          'incident.unauthorisedAccess': 'confirmed',
          'incident.maliciousIntent': 'suspected',
          ...facts,
        }),
        'ir_access',
      );
    expect(access({ 'incident.severeDisruptionCapable': false })).toBe('not_met');
    expect(access({ 'incident.severeDisruptionCapable': true })).toBe('met');
    // The access itself must have occurred; a suspected access leaves it open.
    expect(
      access({
        'incident.unauthorisedAccess': 'suspected',
        'incident.severeDisruptionCapable': true,
      }),
    ).toBe('unknown');
  });

  it('is significant for an MSP on any one criterion', () => {
    const result = run('eu-nis2', MSP, { 'incident.serviceUnavailableMinutes': 45 });
    expect(result.verdict).toBe('met');
    expect(result.suggestedOutcome).toBe('significant');
  });

  it('applies the Implementing Regulation only to the entity types it lists, Art. 23(3) elsewhere', () => {
    const msp = run('eu-nis2', MSP, {});
    const other = run('eu-nis2', OTHER, {});
    expect(status(msp, 'severe_disruption')).toBe('not_applicable');
    expect(status(other, 'msp_unavailable')).toBe('not_applicable');
    expect(status(other, 'ir_loss')).toBe('not_applicable');
    expect(other.missingFacts).toEqual([
      'incident.severeOperationalDisruption',
      'incident.considerableDamageToOthers',
    ]);
  });

  it('is not significant for other entities only when a person answers both questions no', () => {
    const result = run('eu-nis2', OTHER, {
      'incident.severeOperationalDisruption': false,
      'incident.considerableDamageToOthers': false,
    });
    expect(result.verdict).toBe('not_met');
  });
});

describe('GDPR and SEC: judgement with the factors the texts name', () => {
  it('points a breach of special category data towards high risk (EDPB 9/2022 para 102)', () => {
    const result = run(
      'eu-gdpr',
      {},
      {
        'incident.personalDataAffected': true,
        'incident.specialCategoryData': true,
      },
    );
    expect(result.verdict).toBe('judgement');
    expect(result.pointsTowards.map((point) => point.outcome)).toEqual(['risk', 'high_risk']);
  });

  it('never computes materiality', () => {
    const result = run('us-sec-8k', {}, { 'incident.reputationHarm': true });
    expect(result.verdict).toBe('judgement');
    expect(result.suggestedOutcome).toBeNull();
    expect(result.pointsTowards).toEqual([]);
  });
});
