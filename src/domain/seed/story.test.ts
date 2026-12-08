import { isIncidentFactPath } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import story from '../../../rules/demo/northwind-incidents.json';
import { DEMO_CATALOGUE, DEMO_PROFILE } from '../rules/builtin';
import { statedTimes } from '../awareness/statedTime';
import { loadStory, storyDescription, storyIncident } from './story';

describe('the Northwind demo story (F12)', () => {
  const incidents = loadStory(story);

  it('has the live Journey A incident and two past ones, each saying it is demo data', () => {
    expect(incidents.map((i) => i.role)).toEqual(['live', 'history_major', 'history_minor']);
    for (const incident of incidents) {
      expect(incident.summary).toMatch(/^\[Demo\] /);
      expect(incident.description[0]).toMatch(/^Demo data/);
    }
    expect(storyIncident(incidents, 'live')).toMatchObject({
      summary: '[Demo] Card authorisation failures, EU',
      serviceIds: ['auth-gateway', 'card-vault'],
      organization: 'acme',
      resolve: false,
    });
    expect(storyIncident(incidents, 'history_major').plan).toEqual({
      outcomes: { 'eu-dora': 'major' },
    });
  });

  // The judge's first look at awareness forensics (F13): the live incident's
  // note states the page 14 minutes before the ticket, in a zoned time.
  it('writes the live incident’s page 14 minutes before the ticket, where awareness forensics reads it', () => {
    const raisedAt = '2026-12-08T09:30:00.000Z';
    const text = storyDescription(storyIncident(incidents, 'live'), raisedAt);
    expect(text).toContain('was paged by the auth-gateway error-rate alert at 09:16 UTC');
    expect(statedTimes(text, raisedAt).map((stated) => stated.at)).toEqual([
      '2026-12-08T09:16:00.000Z',
      raisedAt,
    ]);
  });

  it('names only services, customers, entities and facts the demo has', () => {
    const services = new Set(DEMO_CATALOGUE.services.map((s) => s.id));
    const customers = new Set(DEMO_CATALOGUE.customers.map((c) => c.id));
    const entities = new Set(DEMO_PROFILE.entities.map((e) => e.id));
    for (const incident of incidents) {
      expect(incident.serviceIds.every((id) => services.has(id))).toBe(true);
      if (incident.organization) expect(customers.has(incident.organization)).toBe(true);
      for (const fact of incident.facts) {
        expect(isIncidentFactPath(fact.path)).toBe(true);
        if (fact.entityId) expect(entities.has(fact.entityId)).toBe(true);
      }
    }
  });

  it('refuses a story without all three incidents, or that does not validate', () => {
    const [live] = story.incidents;
    expect(() => loadStory({ ...story, incidents: [live] })).toThrow(/needs the live incident/);
    expect(() => loadStory({ schemaVersion: 2, incidents: [] })).toThrow(/Invalid demo story/);
    expect(() => storyIncident([], 'live')).toThrow(/no live incident/);
  });
});
