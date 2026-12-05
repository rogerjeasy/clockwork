import type { Checklist, FactPath, Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES } from '../rules/builtin';
import type { FactValues } from '../rules/predicate';
import { assess } from './assess';

// Golden tests of the US checklists (ADR-41) at the boundaries the texts set:
// HIPAA's "500 or more" (164.408(b)) includes 500, its "more than 500
// residents" (164.406(a)) does not.

function checklistOf(id: string): Checklist {
  const regime: Regime | undefined = BUILTIN_REGIMES.find((candidate) => candidate.id === id);
  if (!regime?.trigger.checklist) throw new Error(`${id} ships a checklist`);
  return regime.trigger.checklist;
}

const run = (id: string, entity: FactValues, facts: FactValues, lowerBounds: FactPath[] = []) =>
  assess(checklistOf(id), { entity, facts, lowerBounds: new Set(lowerBounds) });

describe('NYDFS 23 NYCRR 500.1(g): any one limb makes a cybersecurity incident', () => {
  const NY = { 'entity.sectorTags': ['nydfs_covered_entity'] };
  const none = {
    'incident.otherBodyNoticeRequired': false,
    'incident.materialOperationalHarmLikely': false,
    'incident.ransomwareDeployed': false,
  };

  it.each([
    'incident.otherBodyNoticeRequired',
    'incident.materialOperationalHarmLikely',
    'incident.ransomwareDeployed',
  ] as const)('is met by %s alone', (fact) => {
    const result = run('us-nydfs-500', NY, { ...none, [fact]: true });
    expect(result.verdict).toBe('met');
    expect(result.suggestedOutcome).toBe('cybersecurity_incident');
  });

  it('is not met when every limb is answered no', () => {
    const result = run('us-nydfs-500', NY, none);
    expect(result.verdict).toBe('not_met');
    expect(result.suggestedOutcome).toBe('not_cybersecurity_incident');
  });

  it('asks for the facts while a limb is unanswered (fail closed)', () => {
    const result = run('us-nydfs-500', NY, { 'incident.otherBodyNoticeRequired': false });
    expect(result.verdict).toBe('unknown');
    expect(result.missingFacts).toEqual([
      'incident.materialOperationalHarmLikely',
      'incident.ransomwareDeployed',
    ]);
  });
});

describe('NYDFS 500.17(c): an extortion payment points to recording it', () => {
  it('points towards "payment made" once the payment is entered', () => {
    const result = run('us-nydfs-500-17c', {}, { 'incident.extortionPaymentMade': true });
    expect(result.verdict).toBe('judgement');
    expect(result.pointsTowards).toEqual([{ testId: 'payment', outcome: 'payment_made' }]);
  });
});

describe('HIPAA 45 CFR 164.402–164.408: judgement, with the counts the rule sets', () => {
  const towards = (facts: FactValues) =>
    run('us-hipaa', {}, facts).pointsTowards.map((point) => point.outcome);

  it('presumes a breach once PHI is used or disclosed in a way not permitted', () => {
    expect(towards({ 'incident.phiAffected': true })).toEqual(['breach']);
  });

  it('points away from a breach when the PHI was secured, excepted or a low-probability assessment holds', () => {
    expect(
      towards({
        'incident.phiSecured': true,
        'incident.hipaaExceptionApplies': true,
        'incident.phiLowProbabilityOfCompromise': true,
      }),
    ).toEqual(['not_breach', 'not_breach', 'not_breach']);
  });

  it('adds HHS at 500 individuals, not 499 (164.408(b), "500 or more")', () => {
    expect(towards({ 'incident.individualsAffected': 499 })).toEqual([]);
    expect(towards({ 'incident.individualsAffected': 500 })).toEqual(['breach_500']);
  });

  it('adds the media above 500 residents of one State, not at 500 (164.406(a), "more than 500")', () => {
    expect(towards({ 'incident.residentsOfOneStateMax': 500 })).toEqual([]);
    expect(towards({ 'incident.residentsOfOneStateMax': 501 })).toEqual(['breach_500_state']);
  });

  it('is a judgement: the risk assessment is the covered entity’s to make', () => {
    expect(run('us-hipaa', {}, { 'incident.phiAffected': true }).verdict).toBe('judgement');
  });
});
