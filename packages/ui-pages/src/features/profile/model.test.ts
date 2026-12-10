import { SETTINGS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import {
  childrenOf,
  draftOf,
  entityFrom,
  hasProblems,
  problemsOf,
  regimeNames,
  slotsFor,
  withCountry,
  withEntity,
  withoutEntity,
} from './model';

const view = SETTINGS.profile.demo;
const profile = view.profile;
if (!profile) throw new Error('fixture has no profile');
const payments = profile.entities[0];
if (!payments) throw new Error('fixture has no entities');

describe('profile page model (F1.1 P6)', () => {
  it('turns a stored entity into a draft and back, unchanged', () => {
    expect(entityFrom(draftOf(payments, 'UTC'), payments.id)).toEqual(payments);
  });

  it('starts a new entity blank, in the viewer’s zone', () => {
    expect(draftOf(null, 'Europe/Paris')).toMatchObject({
      name: '',
      zone: 'Europe/Paris',
      calendar: '',
    });
  });

  it("follows the country's calendar until someone picks another (ADR-47)", () => {
    const blank = draftOf(null, 'Europe/Berlin');
    const german = withCountry(blank, 'DE');
    expect(german).toMatchObject({ country: 'DE', calendar: 'de-national' });
    expect(withCountry(german, 'AT').calendar).toBe('at-public');
    expect(withCountry(german, 'SG').calendar).toBe('weekends');
    // A calendar chosen by hand stays when the country changes.
    expect(withCountry({ ...german, calendar: 'weekends' }, 'FR').calendar).toBe('weekends');
    expect(withCountry(draftOf(payments, 'UTC'), 'GB').calendar).toBe('uk-ew');
  });

  it('says what a draft lacks before it can be reviewed', () => {
    const blank = draftOf(null, '');
    expect(problemsOf(blank)).toEqual({
      name: 'required',
      country: 'required',
      zone: 'required',
      calendar: 'required',
    });
    expect(hasProblems(problemsOf(draftOf(payments, 'UTC')))).toBe(false);
    expect(problemsOf({ ...draftOf(payments, 'UTC'), turnover: '-3' })).toEqual({
      turnover: 'invalid',
    });
    const regulators = {
      dora: { name: '', shortName: 'CBI', zone: 'Europe/Dublin' },
      gdpr: {
        name: 'Data Protection Commission',
        shortName: 'A'.repeat(17),
        zone: 'Europe/Dublin',
      },
    };
    expect(problemsOf({ ...draftOf(payments, 'UTC'), regulators }).regulators).toEqual({
      dora: 'required',
      gdpr: 'short_too_long',
    });
  });

  it('keeps optional fields out of the entity when left empty, and reads turnover as a number', () => {
    const draft = { ...draftOf(payments, 'UTC'), parentId: '', turnover: ' 2500000 ' };
    const entity = entityFrom(draft, 'x');
    expect(entity.parentId).toBeUndefined();
    expect(entity.annualTurnoverEur).toBe(2_500_000);
    expect(entityFrom({ ...draft, calendar: '' }, 'x').calendar).toBe('weekends');
  });

  it('carries the LEI, reporting currency and contacts through a draft', () => {
    const contact = { name: 'Aoife Byrne', email: 'aoife@example.com', phone: '+44 20 7946 0101' };
    const entity = {
      ...payments,
      lei: '529900T8BM49AURSDO55',
      reportingCurrency: 'EUR',
      contacts: { primary: contact },
    };
    expect(entityFrom(draftOf(entity, 'UTC'), entity.id)).toEqual(entity);
  });

  it('tidies the LEI and currency as typed, and leaves blank details and contacts out', () => {
    const blank = { name: '', email: '', phone: '' };
    const draft = {
      ...draftOf(payments, 'UTC'),
      lei: ' 529900t8bm49aursdo55 ',
      reportingCurrency: 'eur',
      contacts: { primary: blank, secondary: blank },
    };
    expect(problemsOf(draft)).toEqual({});
    const entity = entityFrom(draft, 'x');
    expect(entity).toMatchObject({ lei: '529900T8BM49AURSDO55', reportingCurrency: 'EUR' });
    expect(entity).not.toHaveProperty('contacts');
    const none = entityFrom({ ...draft, lei: ' ', reportingCurrency: '' }, 'x');
    expect(none).not.toHaveProperty('lei');
    expect(none).not.toHaveProperty('reportingCurrency');
  });

  it('says which reporting detail is wrong: the LEI, the currency or a contact’s field', () => {
    const base = draftOf(payments, 'UTC');
    const blank = { name: '', email: '', phone: '' };
    expect(
      problemsOf({
        ...base,
        lei: '529900T8BM49AURSDO56',
        reportingCurrency: 'EURO',
        contacts: {
          primary: { name: '', email: 'aoife', phone: '01 555 0100' },
          secondary: { ...blank, phone: '+44 20 7946 0199' },
        },
      }),
    ).toEqual({
      lei: 'invalid',
      reportingCurrency: 'invalid',
      contacts: {
        primary: { name: 'required', email: 'invalid', phone: 'invalid' },
        secondary: { name: 'required', email: 'required' },
      },
    });
  });

  it('adds, replaces and removes an entity, and starts a first profile with its name', () => {
    const first = withEntity(null, payments, 'Contoso group');
    expect(first).toEqual({
      schemaVersion: 1,
      name: 'Contoso group',
      entities: [payments],
      closures: [],
    });
    const renamed = { ...payments, name: 'Northwind Payments DAC' };
    expect(withEntity(profile, renamed, 'ignored').entities[0]).toEqual(renamed);
    expect(withEntity(profile, { ...payments, id: 'new' }, 'x').entities).toHaveLength(4);
    expect(withoutEntity(profile, payments.id).entities.map((e) => e.id)).not.toContain(
      payments.id,
    );
  });

  it('finds the entities that name one as their group parent', () => {
    expect(childrenOf(profile, 'northwind-holdings').map((e) => e.id)).toEqual([
      'northwind-payments',
      'northwind-digital',
    ]);
  });

  it('asks for the regulators the applying regimes need, and keeps the ones already named', () => {
    const review = SETTINGS.review.addsEntity;
    const draft = draftOf(null, 'UTC');
    const saved = profile.entities.map((e) => e.id);
    expect(slotsFor('northwind-cloud', saved, [view.readiness, review.readiness], draft)).toEqual([
      { key: 'nis2', regimeIds: ['eu-nis2'] },
    ]);
    // Being added, the entity is the one the saved profile lacks.
    expect(slotsFor(null, saved, [view.readiness, review.readiness], draft)).toEqual([
      { key: 'nis2', regimeIds: ['eu-nis2'] },
    ]);
    expect(
      slotsFor(payments.id, saved, [view.readiness], draftOf(payments, 'UTC')).map((s) => s.key),
    ).toEqual(['dora', 'gdpr', 'ico', 'fca']);
    expect(regimeNames(view, ['eu-dora', 'unknown'])).toBe('DORA and unknown');
    expect(regimeNames(view, ['eu-dora', 'eu-gdpr', 'uk-gdpr'])).toBe('DORA, GDPR and UK GDPR');
  });
});
