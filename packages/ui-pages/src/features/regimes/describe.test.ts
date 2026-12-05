import type { Regime } from '@clockwork/shared/rules';
import { SETTINGS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { REGIMES_COPY } from '../../copy';
import {
  appliesOnly,
  citation,
  clockNotes,
  counterpartText,
  describeClock,
  describePredicate,
  requiredWhen,
  roleNames,
  ruleOf,
  thresholds,
} from './describe';

const dora = ruleOf(SETTINGS.regimes.dora.document)!;
const gdpr = ruleOf(SETTINGS.regimes.gdpr.document)!;
const sec = ruleOf(SETTINGS.regimes.sec.document)!;
const obligation = (regime: Regime, kind: string) => {
  const found = regime.obligations.find((o) => o.kind === kind);
  if (!found) throw new Error(kind);
  return found;
};

describe('the Regime Library describers (F1.3 L2)', () => {
  it('reads the rule document the library serves as text, and nothing it cannot read (ADR-42)', () => {
    expect(ruleOf(SETTINGS.regimes.dora.document)?.id).toBe('eu-dora');
    expect(ruleOf('{not json')).toBeNull();
    expect(
      ruleOf(
        JSON.stringify({
          ...dora,
          applicability: { fact: 'incident.later', op: 'eq', value: true },
        }),
      ),
    ).toBeNull();
  });

  it('reads DORA’s applicability as indented lines', () => {
    const lines = describePredicate(dora.applicability);
    expect(lines[0]).toEqual({ depth: 0, text: 'All of these:' });
    expect(lines[1]?.depth).toBe(1);
    expect(lines[1]?.text).toMatch(/^Sector is any of: Credit institution, Payment institution/);
    expect(lines[2]).toEqual({ depth: 1, text: 'Jurisdiction is any of: European Union' });
  });

  it('reads every kind of condition', () => {
    expect(
      describePredicate({
        any: [
          { fact: 'incident.unauthorisedAccess', op: 'eq', value: 'confirmed' },
          { fact: 'incident.unauthorisedAccess', op: 'noneOf', value: ['none'] },
          { not: { fact: 'incident.durationHours', op: 'gte', value: 24 } },
          { fact: 'incident.durationHours', op: 'gt', value: 2 },
          { fact: 'entity.annualTurnoverEur', op: 'lt', value: 10 },
          { fact: 'entity.annualTurnoverEur', op: 'lte', value: 10 },
          { fact: 'entity.country', op: 'anyOf', value: ['IE'] },
        ],
      }).map((l) => l.text),
    ).toEqual([
      'Any of these:',
      'Successful unauthorised access to systems is Yes, established',
      'Successful unauthorised access to systems is none of: No',
      'Not:',
      'Duration is at least 24',
      'Duration is more than 2',
      'Annual turnover (EUR) is less than 10',
      'Annual turnover (EUR) is at most 10',
      'Country is any of: IE',
    ]);
  });

  it('reads yes/no conditions and values it has no label for', () => {
    expect(
      describePredicate({ fact: 'incident.criticalServicesAffected', op: 'eq', value: true })[0]
        ?.text,
    ).toMatch(/ is yes$/);
    expect(
      describePredicate({ fact: 'incident.criticalServicesAffected', op: 'eq', value: false })[0]
        ?.text,
    ).toMatch(/ is no$/);
    expect(
      describePredicate({ fact: 'entity.sectorTags', op: 'anyOf', value: ['legacy_tag'] })[0]?.text,
    ).toBe('Sector is any of: legacy_tag');
    expect(
      describePredicate({ fact: 'entity.jurisdictions', op: 'anyOf', value: ['IE'] })[0]?.text,
    ).toBe('Jurisdiction is any of: IE');
  });

  it('reads each clock: from what, how long, when in the day', () => {
    const initial = obligation(dora, 'initial');
    expect(initial.clocks.map((c) => describeClock(c, dora))).toEqual([
      '4 hours from the decision',
      '24 hours from awareness of the incident',
    ]);
    expect(clockNotes(initial.clocks[1]!)).toEqual([REGIMES_COPY.clock.backstop]);
    expect(describeClock(obligation(dora, 'intermediate').clocks[0]!, dora)).toBe(
      '72 hours from filing the initial notification',
    );
    expect(describeClock(obligation(dora, 'final').clocks[0]!, dora)).toBe(
      '1 month from filing the intermediate report',
    );
    expect(describeClock(obligation(sec, 'item_1_05').clocks[0]!, sec)).toBe(
      '4 business days (US federal holidays) from the decision, due at 17:30 in the regulator’s time zone',
    );
    const subjects = obligation(gdpr, 'data_subjects');
    expect(clockNotes(subjects.clocks[0]!)).toEqual([
      'A target, not a statutory deadline: it never goes overdue.',
    ]);
  });

  it('reads days, a calendar a clock leaves out, and a notice it waits for that is gone', () => {
    const clock = { ...obligation(dora, 'initial').clocks[0]! };
    expect(describeClock({ ...clock, duration: { amount: 2, unit: 'calendar_days' } }, dora)).toBe(
      '2 calendar days from the decision',
    );
    expect(describeClock({ ...clock, duration: { amount: 1, unit: 'business_days' } }, dora)).toBe(
      '1 business day (Weekends only) from the decision',
    );
    expect(describeClock({ ...clock, anchor: { event: 'submission', of: 'gone' } }, dora)).toBe(
      '4 hours from filing the gone',
    );
    expect(clockNotes({ ...clock, pausable: true })).toEqual([REGIMES_COPY.clock.pausable]);
  });

  it('reads a clock from a time the decision states as running from that time (ADR-42)', () => {
    const ransomware = ruleOf(SETTINGS.regimes.ransomware.document)!;
    expect(describeClock(obligation(ransomware, 'payment_report').clocks[0]!, ransomware)).toBe(
      '72 hours from the time stated in the decision: when the payment was made, or when you became aware it was made on your behalf',
    );
  });

  it('says whom a notice goes to, when it is required, who owns and approves it', () => {
    expect(counterpartText(obligation(dora, 'initial'), dora)).toBe(
      'the DORA regulator named in the entity profile',
    );
    expect(counterpartText(obligation(gdpr, 'data_subjects'), gdpr)).toBe('Affected data subjects');
    expect(requiredWhen(obligation(dora, 'initial'), dora)).toBe(
      'Required whenever a notice is owed',
    );
    const subjects = obligation(gdpr, 'data_subjects');
    expect(requiredWhen(subjects, gdpr)).toMatch(/^Required when the outcome is /);
    expect(requiredWhen({ ...subjects, when: ['gone'] }, gdpr)).toBe(
      'Required when the outcome is gone',
    );
    expect(roleNames(['compliance', 'legal'])).toEqual(['Compliance Owner', 'Legal Approver']);
    expect(thresholds(dora)).toEqual(['50%', '75%', '90%']);
    expect(citation(dora, 'dora-19')?.ref).toMatch(/2022\/2554/);
    expect(citation(dora, 'nope')).toBeNull();
  });
});

describe('the US regimes in words (ADR-41)', () => {
  const hipaa = ruleOf(SETTINGS.regimes.hipaa.document)!;
  const payment = ruleOf(SETTINGS.regimes.nydfsPayment.document)!;

  it('counts the annual log from the end of the calendar year', () => {
    expect(describeClock(obligation(hipaa, 'hhs_annual').clocks[0]!, hipaa)).toBe(
      '60 calendar days after the end of the calendar year of discovery',
    );
  });

  it('counts a payment notice from the payment, not from recording it', () => {
    expect(describeClock(obligation(payment, 'payment_notice').clocks[0]!, payment)).toBe(
      '24 hours from the time stated in the decision: when the extortion payment was made',
    );
  });

  it('says which entities a notice is for when the rule scopes it', () => {
    expect(appliesOnly(obligation(hipaa, 'covered_entity'))).toBe(
      'Only for an entity where: Sector is any of: HIPAA business associate',
    );
    expect(appliesOnly(obligation(payment, 'payment_notice'))).toBeNull();
  });
});
