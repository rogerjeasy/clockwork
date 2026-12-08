import { describe, expect, it } from 'vitest';
import { uiContracts } from './registry';
import { getProfile, profileHistory, reviewProfile } from './v2/profile';

const changed = (fields: readonly string[]) => ({
  kind: 'entity_changed',
  entityId: 'northwind-payments',
  name: 'Northwind Payments Ltd',
  fields,
});

describe('v2 profile review and history', () => {
  it('names a change to an entity’s LEI, reporting currency or contacts', () => {
    const review = reviewProfile.output.safeParse({
      changes: [changed(['lei', 'reportingCurrency', 'contacts'])],
      readiness: [],
      effects: [],
      truncated: false,
      reasonRequired: false,
    });
    expect(review.success).toBe(true);
    const history = profileHistory.output.safeParse({
      entries: [
        {
          version: 2,
          at: '2026-12-06T09:00:00.000Z',
          by: 'acc-admin',
          reason: null,
          changes: [changed(['contacts'])],
        },
      ],
      people: [],
    });
    expect(history.success).toBe(true);
  });

  it('refuses a field the profile does not have', () => {
    const review = reviewProfile.output.safeParse({
      changes: [changed(['title'])],
      readiness: [],
      effects: [],
      truncated: false,
      reasonRequired: false,
    });
    expect(review.success).toBe(false);
  });

  it('replaces v1, whose closed field enum an older reader would reject (api.md)', () => {
    expect(Object.keys(uiContracts)).toEqual(
      expect.arrayContaining(['v2.profile.review', 'v2.profile.history']),
    );
    expect(Object.keys(uiContracts)).not.toEqual(expect.arrayContaining(['v1.profile.review']));
    expect(Object.keys(uiContracts)).not.toEqual(expect.arrayContaining(['v1.profile.history']));
  });

  it('serves the view and the save in v2, whose stored calendar gained national values (ADR-46)', () => {
    expect(Object.keys(uiContracts)).toEqual(
      expect.arrayContaining(['v2.profile.get', 'v2.profile.save']),
    );
    expect(Object.keys(uiContracts)).not.toEqual(expect.arrayContaining(['v1.profile.get']));
    expect(Object.keys(uiContracts)).not.toEqual(expect.arrayContaining(['v1.profile.save']));
    const profile = {
      schemaVersion: 1,
      name: 'Group',
      entities: [
        {
          id: 'de',
          name: 'DE GmbH',
          country: 'DE',
          zone: 'Europe/Berlin',
          calendar: 'de-national',
          sectorTags: [],
          jurisdictions: ['EU'],
          regulators: {},
        },
      ],
      closures: [{ calendar: 'uk-ew', date: '2027-06-07', name: 'One-off bank holiday' }],
    };
    expect(
      getProfile.output.safeParse({
        profile,
        changed: null,
        readiness: [],
        regimes: [],
        canEdit: true,
        people: [],
      }).success,
    ).toBe(true);
  });
});
