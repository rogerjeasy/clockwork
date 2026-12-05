import { INCIDENT_FACTS } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { DRILL_SCENARIOS, drillIncident, drillScenario, drillScenarioTitle } from './scenarios';

describe('the drill catalogue', () => {
  it('ships journeys A to C with unique ids', () => {
    expect(DRILL_SCENARIOS.map((scenario) => scenario.id)).toEqual([
      'dora-payments-outage',
      'ransomware-hospital',
      'sec-materiality',
    ]);
  });

  it('establishes only incident-wide facts, so any entity profile takes them', () => {
    for (const scenario of DRILL_SCENARIOS) {
      for (const fact of scenario.facts) expect(INCIDENT_FACTS[fact.path].scope).toBe('incident');
    }
  });

  it('finds a scenario and names one this version no longer ships by its id', () => {
    expect(drillScenario('sec-materiality')?.title).toBe('SEC materiality at a US-listed company');
    expect(drillScenario('gone')).toBeUndefined();
    expect(drillScenarioTitle('dora-payments-outage')).toBe('DORA payments outage');
    expect(drillScenarioTitle('gone')).toBe('gone');
  });
});

describe('drillIncident', () => {
  const scenario = DRILL_SCENARIOS[0];

  it('prefixes the summary and says it is a drill first', () => {
    if (!scenario) throw new Error('no scenario');
    const incident = drillIncident(scenario, 60);
    expect(incident.summary).toBe('DRILL · Card authorisation failures, EU');
    expect(incident.description.startsWith('DRILL: this is a Clockwork tabletop exercise')).toBe(
      true,
    );
    expect(incident.description).toContain('passes in 4 min');
    expect(incident.description).toContain('• About one virtual hour in');
  });

  it('says how fast four hours pass at any compression', () => {
    if (!scenario) throw new Error('no scenario');
    expect(drillIncident(scenario, 720).description).toContain('passes in 20 s');
  });
});
