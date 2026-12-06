import type {
  DraftSourcePath,
  Template,
  TemplateField,
  TemplateReport,
} from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_TEMPLATES, templateReportFor } from '../rules/builtin';
import type { DraftValue } from './draft';
import { fillReport, formatHours } from './fill';

const sources = (entries: Partial<Record<DraftSourcePath, DraftValue>>) =>
  new Map(Object.entries(entries)) as ReadonlyMap<DraftSourcePath, DraftValue>;

function dora(kind: string) {
  const found = templateReportFor(BUILTIN_TEMPLATES, 'eu-dora', kind);
  if (!found) throw new Error('DORA has the report');
  return found;
}

describe('fillReport (F5 D1, D3)', () => {
  const { template, report } = dora('initial');
  const filled = fillReport({
    template,
    report,
    sources: sources({
      'entity.name': 'Northwind Payments Ltd',
      'entity.sectorTags': ['payment_institution', 'gdpr_controller'],
      'incident.key': 'INC-412',
      'incident.awarenessAt': '2026-11-14T01:12:00.000Z',
      'decision.decidedAt': '2026-11-14T01:44:00.000Z',
      'impact.eeaStates': ['IE', 'DE', 'FR'],
      'checklist.testsMet': ['critical_services', 'geography', 'malicious_access', 'duration'],
    }),
  });
  const field = (id: string) => filled.find((f) => f.fieldId === id);

  it('fills what Clockwork knows, naming the source', () => {
    expect(field('2.1')).toMatchObject({
      value: 'INC-412',
      origin: 'filled',
      sources: ['incident.key'],
    });
    expect(field('2.3')).toMatchObject({
      value: '2026-11-14T01:44:00.000Z',
      sources: ['decision.decidedAt'],
    });
    expect(field('2.6')).toMatchObject({ value: ['IE', 'DE', 'FR'], origin: 'filled' });
  });

  it('writes the report’s own type of submission', () => {
    expect(field('1.1')).toMatchObject({
      value: 'initial_notification',
      origin: 'filled',
      sources: [],
    });
  });

  it('translates sector tags into the form’s entity types, leaving tags the form does not know', () => {
    expect(field('1.4')).toMatchObject({
      value: ['payment_institution'],
      sources: ['entity.sectorTags'],
    });
  });

  it('lists the classification criteria the checklist found met, each once, in the form’s order', () => {
    // Malicious access counts under data losses (CDR 2024/1772 Art. 9(5)(b)).
    expect(field('2.5')?.value).toEqual([
      'duration_and_service_downtime',
      'geographical_spread',
      'data_losses',
      'critical_services_affected',
    ]);
  });

  it('leaves narrative fields to a person, with what to look at', () => {
    expect(field('2.4')).toMatchObject({ value: null, origin: 'person' });
    expect(field('2.4')?.lookAt).toContain('impact.services');
  });

  it('flags what it cannot know yet, and where to supply it', () => {
    expect(field('1.13')).toMatchObject({
      value: null,
      origin: 'missing',
      missing: ['entity.parentName'],
    });
  });

  it('keeps each field’s requirement for this report', () => {
    expect(field('2.3')?.required).toBe('mandatory');
    expect(field('4.6')?.required).toBe('optional');
  });
});

describe('fillReport for a short form', () => {
  it('asks only for the fields this report requires, in the form’s order (NIS2 early warning)', () => {
    const found = templateReportFor(BUILTIN_TEMPLATES, 'eu-nis2', 'early_warning');
    if (!found) throw new Error('NIS2 has an early warning');
    const filled = fillReport({ ...found, sources: sources({}) });
    expect(filled.map((f) => f.fieldId)).toEqual([
      'suspected_unlawful_or_malicious',
      'possible_cross_border_impact',
    ]);
  });
});

describe('fillReport formats and edge cases', () => {
  const base = (
    field: Omit<TemplateField, 'citation' | 'label' | 'description'>,
  ): { template: Template; report: TemplateReport } => {
    const full = { ...field, label: 'L', description: 'D', citation: 'law' };
    const report: TemplateReport = {
      id: 'r',
      label: 'R',
      obligation_kinds: ['k'],
      fields: [{ field: full.id, required: 'mandatory' }],
    };
    return {
      template: {
        regime: 'x',
        version: '2026.10',
        name: 'X',
        citations: [{ id: 'law', ref: 'L' }],
        fields: [full],
        reports: [report],
      },
      report,
    };
  };
  const one = (
    field: Omit<TemplateField, 'citation' | 'label' | 'description'>,
    known: Partial<Record<DraftSourcePath, DraftValue>>,
  ) => fillReport({ ...base(field), sources: sources(known) })[0];

  it('writes hours as DD:HH:MM, as DORA 3.15 and 3.16 ask', () => {
    expect(
      one(
        {
          id: 'd',
          type: 'text',
          fill: { kind: 'source', source: 'fact.incident.downtimeHours', format: 'dd_hh_mm' },
        },
        { 'fact.incident.downtimeHours': 27.5 },
      )?.value,
    ).toBe('01:03:30');
  });

  it('writes an amount in thousands, as DORA 4.13 asks', () => {
    expect(
      one(
        {
          id: 'c',
          type: 'number',
          fill: { kind: 'source', source: 'fact.incident.economicImpactEur', format: 'thousands' },
        },
        { 'fact.incident.economicImpactEur': 2500 },
      )?.value,
    ).toBe(2.5);
  });

  it('starts a person’s field from the profile when it knows the fact, naming it', () => {
    const lei: Omit<TemplateField, 'citation' | 'label' | 'description'> = {
      id: '1.3',
      type: 'text',
      fill: { kind: 'person', prefill: 'entity.lei', look_at: ['entity.name'] },
    };
    expect(one(lei, { 'entity.lei': '529900T8BM49AURSDO55' })).toMatchObject({
      value: '529900T8BM49AURSDO55',
      origin: 'filled',
      sources: ['entity.lei'],
      missing: [],
      lookAt: ['entity.name'],
    });
  });

  it('leaves a prefilled field to a person, as before, while the profile lacks the fact', () => {
    const lei: Omit<TemplateField, 'citation' | 'label' | 'description'> = {
      id: '1.3',
      type: 'text',
      fill: { kind: 'person', prefill: 'entity.lei', look_at: [] },
    };
    for (const known of [{}, { 'entity.lei': '' }]) {
      expect(one(lei, known)).toMatchObject({
        value: null,
        origin: 'person',
        sources: [],
        missing: [],
      });
    }
  });

  it('writes a list or a number into a text field as text', () => {
    expect(
      one(
        { id: 's', type: 'long_text', fill: { kind: 'source', source: 'impact.services' } },
        { 'impact.services': ['auth-gateway', 'card-vault'] },
      )?.value,
    ).toBe('auth-gateway, card-vault');
    expect(
      one(
        { id: 'n', type: 'text', fill: { kind: 'source', source: 'impact.customers' } },
        { 'impact.customers': 14 },
      )?.value,
    ).toBe('14');
  });

  it('picks the first matching choice for a single choice, and is missing when none maps', () => {
    const field = {
      id: 'c',
      type: 'choice' as const,
      choices: [
        { code: 'a', label: 'A' },
        { code: 'b', label: 'B' },
      ],
      fill: {
        kind: 'mapped' as const,
        source: 'entity.sectorTags' as const,
        map: { t2: 'b', t1: 'a' },
      },
    };
    expect(one(field, { 'entity.sectorTags': ['t2', 't1'] })?.value).toBe('a');
    expect(one(field, { 'entity.sectorTags': ['other'] })).toMatchObject({
      value: null,
      origin: 'missing',
    });
    expect(one(field, {})).toMatchObject({ origin: 'missing', missing: ['entity.sectorTags'] });
  });

  it('is missing when no value maps to a choice the field offers, never an empty answer (F5 §4)', () => {
    const field = {
      id: 'c',
      type: 'multi_choice' as const,
      fill: { kind: 'mapped' as const, source: 'entity.sectorTags' as const, map: { t: 'a' } },
    };
    expect(one(field, { 'entity.sectorTags': ['t'] })).toMatchObject({
      value: null,
      origin: 'missing',
      missing: ['entity.sectorTags'],
    });
  });

  it('is missing when a source is known but empty: no services, no Member States, no text', () => {
    const list = {
      id: 'l',
      type: 'country_list' as const,
      fill: { kind: 'source' as const, source: 'impact.memberStates' as const },
    };
    const text = {
      id: 't',
      type: 'long_text' as const,
      fill: { kind: 'source' as const, source: 'impact.services' as const },
    };
    expect(one(list, { 'impact.memberStates': [] })).toMatchObject({
      value: null,
      origin: 'missing',
      missing: ['impact.memberStates'],
    });
    expect(one(text, { 'impact.services': [] })).toMatchObject({ value: null, origin: 'missing' });
    expect(
      one(
        { id: 's', type: 'text', fill: { kind: 'source', source: 'incident.summary' } },
        { 'incident.summary': '  ' },
      ),
    ).toMatchObject({ origin: 'missing' });
  });

  it('is missing a by-report value the template does not give for this report', () => {
    expect(
      one({ id: 'b', type: 'text', fill: { kind: 'by_report', values: { other: 'x' } } }, {}),
    ).toMatchObject({ value: null, origin: 'missing', missing: [] });
  });

  it('is missing the criteria until the checklist has been assessed', () => {
    const field = {
      id: 't',
      type: 'multi_choice' as const,
      choices: [{ code: 'a', label: 'A' }],
      fill: { kind: 'tests_met' as const, map: { x: 'a' } },
    };
    expect(one(field, {})).toMatchObject({ origin: 'missing', missing: ['checklist.testsMet'] });
    // No criterion met yet is not an answer to "which criteria triggered the report".
    expect(one(field, { 'checklist.testsMet': [] })).toMatchObject({
      value: null,
      origin: 'missing',
    });
  });
});

describe('formatHours', () => {
  it('rounds to the minute and pads each part', () => {
    expect(formatHours(0)).toBe('00:00:00');
    expect(formatHours(49.999)).toBe('02:02:00');
  });
});
