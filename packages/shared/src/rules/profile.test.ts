import { describe, expect, it } from 'vitest';
import { isPhoneNumber, parseEntityProfile, type EntityProfileInput } from './profile';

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

describe('reporting details (LEI, currency, contacts)', () => {
  const entity = () => profile().entities[0]!;
  const withEntity = (patch: Record<string, unknown>) => ({
    ...profile(),
    entities: [{ ...entity(), ...patch }],
  });
  const contact = { name: 'Aoife Byrne', email: 'aoife@example.com', phone: '+353 1 555 0100' };

  it('accepts an entity with its LEI, reporting currency and both contacts', () => {
    const input = withEntity({
      lei: '529900T8BM49AURSDO55',
      reportingCurrency: 'EUR',
      contacts: { primary: contact, secondary: { ...contact, name: 'Security operations' } },
    });
    expect(issuesOf(input)).toEqual([]);
  });

  it('keeps a profile stored before these details existed valid', () => {
    expect(issuesOf(profile())).toEqual([]);
  });

  it('accepts one contact without the other', () => {
    expect(issuesOf(withEntity({ contacts: { primary: contact } }))).toEqual([]);
    expect(issuesOf(withEntity({ contacts: { secondary: contact } }))).toEqual([]);
  });

  it('refuses an LEI whose check digits are wrong', () => {
    expect(issuesOf(withEntity({ lei: '529900T8BM49AURSDO56' }))).toContain(
      'Must be an LEI (ISO 17442) with valid check digits',
    );
  });

  it('refuses a currency that is not three upper-case letters', () => {
    for (const reportingCurrency of ['eur', 'EU', 'EURO']) {
      expect(issuesOf(withEntity({ reportingCurrency }))).toContain(
        'Must be an ISO 4217 code such as EUR',
      );
    }
  });

  it('refuses a contact without a name, a valid email or an international phone number', () => {
    const bad = (patch: Record<string, string>) =>
      issuesOf(withEntity({ contacts: { primary: { ...contact, ...patch } } }));
    expect(bad({ name: '' })).not.toEqual([]);
    expect(bad({ email: 'aoife' })).not.toEqual([]);
    for (const phone of ['01 555 0100', '+353', '+353 1 555 0100 ext. 2', `+${'1'.repeat(16)}`]) {
      expect(bad({ phone })).toContain('Must be a phone number with its international prefix');
    }
  });

  it('accepts the usual ways of writing an international number', () => {
    for (const phone of [
      '+35315550100',
      '+1 (212) 555-0100',
      '+44 20 7946 0000',
      '+61.2.5550.0100',
    ]) {
      expect(isPhoneNumber(phone)).toBe(true);
    }
  });

  it('refuses a contact field it does not know', () => {
    expect(
      issuesOf(withEntity({ contacts: { primary: { ...contact, title: 'CISO' } } })),
    ).not.toEqual([]);
    expect(issuesOf(withEntity({ contacts: { tertiary: contact } }))).not.toEqual([]);
  });
});
