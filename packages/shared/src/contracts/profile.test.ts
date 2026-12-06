import { describe, expect, it } from 'vitest';
import { uiContracts } from './registry';
import { profileHistory, reviewProfile } from './v2/profile';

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
});
