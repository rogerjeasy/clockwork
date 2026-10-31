import { describe, expect, it } from 'vitest';
import { parseEntityProfile, type EntityProfileInput } from './profile';

function profile(): EntityProfileInput {
  return {
    schemaVersion: 1,
    name: 'Northwind group',
    entities: [
      {
        id: 'northwind-payments',
        name: 'Northwind Payments Ltd',
        country: 'IE',
        zone: 'Europe/Dublin',
        calendar: 'ie-public',
        sectorTags: ['payment_institution'],
        jurisdictions: ['EU', 'IE'],
        regulators: {
          dora: { name: 'Central Bank of Ireland', shortName: 'CBI', zone: 'Europe/Dublin' },
        },
      },
    ],
  };
}

function issuesOf(input: unknown): string[] {
  const result = parseEntityProfile(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('parseEntityProfile', () => {
  it('accepts a well-formed profile with no ad-hoc closures', () => {
    const result = parseEntityProfile(profile());
    expect(result.success && result.data.closures).toEqual([]);
  });

  it('rejects a time zone that is not an IANA zone', () => {
    const input = profile();
    const [entity] = input.entities;
    if (entity) entity.zone = 'Europe/Atlantis';
    expect(issuesOf(input)).toContain('Must be an IANA time zone such as Europe/Dublin');
  });

  it('rejects duplicate entity ids', () => {
    const input = profile();
    const [entity] = input.entities;
    if (entity) input.entities.push(entity);
    expect(issuesOf(input)).toContain('Duplicate entity "northwind-payments"');
  });

  it('accepts ad-hoc closures on a calendar, such as an unscheduled SEC closure', () => {
    const input = {
      ...profile(),
      closures: [{ calendar: 'us-federal', date: '2027-01-09', name: 'National day of mourning' }],
    };
    expect(issuesOf(input)).toEqual([]);
  });

  it('rejects a closure on a date that does not exist', () => {
    const input = {
      ...profile(),
      closures: [{ calendar: 'us-federal', date: '2027-02-30', name: 'x' }],
    };
    expect(issuesOf(input)).not.toEqual([]);
  });

  describe('group structure', () => {
    function group(parents: Record<string, string>): EntityProfileInput {
      const base = profile();
      const [template] = base.entities;
      if (!template) throw new Error('fixture has an entity');
      return {
        ...base,
        entities: ['payments', 'digital', 'holdings'].map((id) => ({
          ...template,
          id,
          ...(parents[id] !== undefined && { parentId: parents[id] }),
        })),
      };
    }

    it('accepts subsidiaries that name their parent', () => {
      expect(issuesOf(group({ payments: 'holdings', digital: 'holdings' }))).toEqual([]);
    });

    it('rejects a parent that is not in the profile', () => {
      expect(issuesOf(group({ payments: 'acme' }))).toContain(
        'Entity "payments" names unknown parent "acme"',
      );
    });

    it('rejects an entity that is its own ancestor', () => {
      expect(issuesOf(group({ payments: 'digital', digital: 'payments' }))).toContain(
        'Entity "payments" is its own ancestor',
      );
    });
  });

  it('holds no more than every view of it carries (F1.2 review)', () => {
    const entity = profile().entities[0]!;
    const many = Array.from({ length: 51 }, (_, i) => ({ ...entity, id: `e-${String(i)}` }));
    expect(issuesOf({ ...profile(), entities: many })).not.toEqual([]);
    expect(issuesOf({ ...profile(), name: 'x'.repeat(201) })).not.toEqual([]);
    expect(
      issuesOf({ ...profile(), entities: [{ ...entity, name: 'x'.repeat(201) }] }),
    ).not.toEqual([]);
    const tags = Array.from({ length: 51 }, (_, i) => `t${String(i)}`);
    expect(issuesOf({ ...profile(), entities: [{ ...entity, sectorTags: tags }] })).not.toEqual([]);
    const regulator = { name: 'x'.repeat(201), shortName: 'X', zone: 'UTC' };
    expect(
      issuesOf({ ...profile(), entities: [{ ...entity, regulators: { dora: regulator } }] }),
    ).not.toEqual([]);
  });
});
