import { describe, expect, it } from 'vitest';
import { checkTemplate, templateSchema, type TemplateInput } from './template';

function sample(): TemplateInput {
  return {
    regime: 'eu-dora',
    version: '2026.10',
    name: 'DORA major ICT-related incident report',
    citations: [
      {
        id: 'its',
        ref: 'ITS (EU) 2025/302 Annex II',
        url: 'https://eur-lex.europa.eu/eli/reg_impl/2025/302/oj',
      },
    ],
    fields: [
      {
        id: '1.1',
        label: 'Type of submission',
        description: 'Indicate the type of report.',
        citation: 'its',
        type: 'choice',
        choices: [
          { code: 'initial_notification', label: 'initial notification' },
          { code: 'intermediate_report', label: 'intermediate report' },
        ],
        fill: {
          kind: 'by_report',
          values: { initial: 'initial_notification', intermediate: 'intermediate_report' },
        },
      },
      {
        id: '2.2',
        label: 'Date and time of detection',
        description: 'When the entity became aware.',
        citation: 'its',
        type: 'datetime',
        fill: { kind: 'source', source: 'incident.awarenessAt' },
      },
      {
        id: '2.5',
        label: 'Classification criteria',
        description: 'Criteria that triggered the report.',
        citation: 'its',
        type: 'multi_choice',
        choices: [{ code: 'geographical_spread', label: 'geographical spread' }],
        fill: { kind: 'tests_met', map: { geography: 'geographical_spread' } },
      },
      {
        id: '2.4',
        label: 'Description',
        description: 'Describe the incident.',
        citation: 'its',
        type: 'long_text',
        fill: {
          kind: 'person',
          guidance: 'What happened, to which services.',
          look_at: ['impact.services'],
        },
      },
    ],
    reports: [
      {
        id: 'initial',
        label: 'Initial notification',
        obligation_kinds: ['initial'],
        fields: [
          { field: '1.1', required: 'mandatory' },
          { field: '2.2', required: 'mandatory' },
          { field: '2.5', required: 'mandatory' },
          { field: '2.4', required: 'conditional', condition: 'When known.' },
        ],
      },
      {
        id: 'intermediate',
        label: 'Intermediate report',
        obligation_kinds: ['intermediate'],
        fields: [{ field: '1.1', required: 'mandatory' }],
      },
    ],
  };
}

const problems = (input: unknown) => {
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues.map((i) => i.message);
  return checkTemplate(parsed.data);
};

describe('templateSchema (F5 D2)', () => {
  it('accepts a template whose fields, fills and reports fit together', () => {
    expect(problems(sample())).toEqual([]);
  });

  it('refuses a source the vocabulary does not have', () => {
    const t = sample();
    t.fields[1] = { ...t.fields[1]!, fill: { kind: 'source', source: 'incident.colour' } };
    expect(problems(t).join()).toMatch(/source/);
  });

  it('refuses LLM drafting, which is reserved until it is enabled (ADR-29)', () => {
    const t = sample();
    t.fields[3] = { ...t.fields[3]!, fill: { kind: 'llm', prompt: 'Describe it' } as never };
    expect(problems(t)).not.toEqual([]);
  });

  it('refuses a choice code the field does not offer', () => {
    const t = sample();
    t.fields[2] = { ...t.fields[2]!, fill: { kind: 'tests_met', map: { geography: 'nowhere' } } };
    expect(problems(t)).toContain('Field 2.5 maps to "nowhere", which is not one of its choices.');
  });

  it('refuses a value for a report the template does not have', () => {
    const t = sample();
    t.fields[0] = {
      ...t.fields[0]!,
      fill: { kind: 'by_report', values: { final: 'initial_notification' } },
    };
    expect(problems(t)).toContain(
      'Field 1.1 has a value for report "final", which the template does not have.',
    );
  });

  it('refuses a source whose type cannot fill the field', () => {
    const t = sample();
    t.fields[1] = { ...t.fields[1]!, fill: { kind: 'source', source: 'impact.services' } };
    expect(problems(t)).toContain(
      'Field 2.2 is a datetime field and cannot be filled from impact.services (text_list).',
    );
  });

  it('lets a person’s field start from a profile fact, such as the entity’s LEI', () => {
    const t = sample();
    t.fields[3] = {
      ...t.fields[3]!,
      type: 'text',
      fill: { kind: 'person', prefill: 'entity.lei', look_at: [] },
    };
    expect(problems(t)).toEqual([]);
  });

  it('refuses a prefill whose type cannot fill the field, or that the vocabulary lacks', () => {
    const t = sample();
    t.fields[1] = { ...t.fields[1]!, fill: { kind: 'person', prefill: 'entity.lei', look_at: [] } };
    expect(problems(t)).toContain(
      'Field 2.2 is a datetime field and cannot be filled from entity.lei (text).',
    );
    t.fields[1] = {
      ...t.fields[1],
      fill: { kind: 'person', prefill: 'entity.fax', look_at: [] },
    };
    expect(problems(t).join()).toMatch(/source/);
  });

  it('refuses a report that lists an unknown field, or one field twice', () => {
    const t = sample();
    t.reports[1] = {
      ...t.reports[1]!,
      fields: [
        { field: '9.9', required: 'mandatory' },
        { field: '1.1', required: 'optional' },
        { field: '1.1', required: 'optional' },
      ],
    };
    expect(problems(t)).toEqual(
      expect.arrayContaining([
        'Report intermediate lists field 9.9, which the template does not define.',
        'Report intermediate lists field 1.1 more than once.',
      ]),
    );
  });

  it('refuses an unknown citation and duplicate field ids', () => {
    const t = sample();
    t.fields.push({ ...t.fields[1]!, citation: 'nowhere' });
    expect(problems(t)).toEqual(
      expect.arrayContaining([
        'Field ids must be unique: 2.2.',
        'Field 2.2 cites "nowhere", which the template does not list.',
      ]),
    );
  });

  it('requires choices on choice fields only', () => {
    const t = sample();
    t.fields[1] = { ...t.fields[1]!, choices: [{ code: 'a', label: 'A' }] };
    expect(problems(t).join()).toMatch(/choices/);
  });

  it('formats a number of hours as DD:HH:MM text, and an amount in thousands, when the form says so', () => {
    const t = sample();
    t.fields.push(
      {
        id: '3.16',
        label: 'Service downtime',
        description: 'DD:HH:MM.',
        citation: 'its',
        type: 'text',
        fill: { kind: 'source', source: 'fact.incident.downtimeHours', format: 'dd_hh_mm' },
      },
      {
        id: '4.13',
        label: 'Costs',
        description: 'In thousands.',
        citation: 'its',
        type: 'number',
        fill: { kind: 'source', source: 'fact.incident.economicImpactEur', format: 'thousands' },
      },
    );
    expect(problems(t)).toEqual([]);
  });

  it('refuses a format the source or field cannot take', () => {
    const t = sample();
    t.fields[1] = {
      ...t.fields[1]!,
      fill: { kind: 'source', source: 'incident.awarenessAt', format: 'dd_hh_mm' },
    };
    expect(problems(t)).toContain('Field 2.2 cannot format incident.awarenessAt as dd_hh_mm.');
  });

  it('lets a contractual template cite the contract without a public link', () => {
    const t = sample();
    t.citations.push({ id: 'contract', ref: 'Your agreement’s notification clause' });
    expect(problems(t)).toEqual([]);
  });
});
