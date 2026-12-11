import { describe, expect, it } from 'vitest';
import {
  FACTS,
  INCIDENT_FACTS,
  factType,
  isIncidentFactPath,
  type FactPath,
  type IncidentFactDefinition,
} from './facts';

const paths = Object.keys(INCIDENT_FACTS) as (keyof typeof INCIDENT_FACTS)[];

describe('incident facts (F2 design §7)', () => {
  it('are part of the vocabulary rules may reference', () => {
    for (const path of paths) expect(Object.keys(FACTS)).toContain(path);
  });

  it('each say what they are, why they matter and where they are grouped', () => {
    for (const path of paths) {
      const fact = INCIDENT_FACTS[path];
      expect(fact.label, path).not.toBe('');
      expect(fact.help, path).not.toBe('');
      expect(['incident', 'entity'], path).toContain(fact.scope);
    }
  });

  it('name their choices when they are text or a set, each choice once', () => {
    for (const path of paths) {
      const fact: IncidentFactDefinition = INCIDENT_FACTS[path];
      if (fact.freeText === true) {
        // A short text a person writes (ADR-54): text, and no choices to pick from.
        expect(fact.type, path).toBe('text');
        expect(fact.options, path).toBeUndefined();
      } else if (fact.type === 'text' || fact.type === 'text_set') {
        const ids = (fact.options ?? []).map((option) => option.id);
        expect(ids.length, path).toBeGreaterThan(1);
        expect(new Set(ids).size, path).toBe(ids.length);
      }
    }
  });

  it('scope facts about one legal entity to that entity (D15)', () => {
    const entityScoped: FactPath[] = [
      'incident.criticalServicesAffected',
      'incident.clientsAffectedPercent',
      'incident.economicImpactEur',
      'incident.directFinancialLossPercentOfTurnover',
    ];
    for (const path of entityScoped)
      expect(INCIDENT_FACTS[path as keyof typeof INCIDENT_FACTS].scope).toBe('entity');
    expect(INCIDENT_FACTS['incident.durationHours'].scope).toBe('incident');
    expect(INCIDENT_FACTS['incident.unauthorisedAccess'].scope).toBe('incident');
  });

  it('types thresholds as numbers', () => {
    expect(factType('incident.memberStatesAffected')).toBe('number');
    expect(factType('incident.unauthorisedAccess')).toBe('text');
    expect(factType('incident.reputationalImpact')).toBe('text_set');
  });

  it('tells incident facts from entity facts', () => {
    expect(isIncidentFactPath('incident.downtimeHours')).toBe(true);
    expect(isIncidentFactPath('entity.country')).toBe(false);
    expect(isIncidentFactPath('toString')).toBe(false);
  });
});
