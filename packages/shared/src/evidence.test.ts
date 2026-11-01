import { describe, expect, it } from 'vitest';
import { EVIDENCE_COPY, factValueText, shortHash } from './evidence';

describe('factValueText', () => {
  it('words yes/no, numbers with their unit, choices by label and sets as a list', () => {
    expect(factValueText('incident.personalDataAffected', true)).toBe('Yes');
    expect(factValueText('incident.personalDataAffected', false)).toBe('No');
    expect(factValueText('incident.downtimeHours', 3)).toBe('3 h');
    expect(factValueText('incident.clientsAffectedPercent', 12.5)).toBe('12.5 %');
    expect(factValueText('incident.economicImpactEur', 150000)).toBe('EUR 150,000');
    expect(factValueText('incident.memberStatesAffected', 5)).toBe('5');
    expect(factValueText('incident.unauthorisedAccess', 'confirmed')).toBe('Yes, established');
    expect(factValueText('incident.dataImpact', ['availability', 'integrity'])).toBe(
      'Availability, Integrity',
    );
  });

  it('says "at least" for a lower bound, and an empty set or unknown value plainly', () => {
    expect(factValueText('incident.memberStatesAffected', 2, 'at_least')).toBe('at least 2');
    expect(factValueText('incident.dataImpact', [])).toBe('No');
    expect(factValueText('incident.downtimeHours', null)).toBe('Unknown');
  });

  it('keeps a choice or a fact this version does not know as it was recorded', () => {
    expect(factValueText('incident.unauthorisedAccess', 'retired-choice')).toBe('retired-choice');
    expect(factValueText('incident.renamedLater', 'x')).toBe('x');
    expect(factValueText('incident.renamedLater', 4)).toBe('4');
    expect(factValueText('incident.renamedLater', true)).toBe('Yes');
    expect(factValueText('incident.renamedLater', ['a', 'b'])).toBe('a, b');
  });
});

describe('shortHash', () => {
  it('shows the first eight characters, as the tab and the record print them', () => {
    expect(shortHash('a91f0c3e'.padEnd(64, '0'))).toBe('a91f0c3e…');
  });
});

describe('EVIDENCE_COPY.report.pageTitle', () => {
  it('names the Confluence page after the incident, unique within the space', () => {
    expect(EVIDENCE_COPY.report.pageTitle('INC-412')).toBe('INC-412 · Regulatory Record');
  });
});

describe('EVIDENCE_COPY', () => {
  it('counts what a pack and a timeline hold', () => {
    expect(EVIDENCE_COPY.fields({ filled: 3, edited: 1, person: 0, missing: 2 })).toBe(
      '3 filled from facts, 1 edited, 2 empty',
    );
    expect(EVIDENCE_COPY.fields({ filled: 0, edited: 0, person: 1, missing: 0 })).toBe(
      '1 written by a person',
    );
    expect(EVIDENCE_COPY.fields({ filled: 0, edited: 0, person: 0, missing: 0 })).toBe('No fields');
    expect(EVIDENCE_COPY.covers(1)).toBe('Event 1');
    expect(EVIDENCE_COPY.covers(12)).toBe('Events 1 to 12');
  });
});
