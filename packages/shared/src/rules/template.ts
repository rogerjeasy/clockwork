import { z } from 'zod';
import { duplicates, slugSchema as slug } from './common';
import {
  DRAFT_SOURCES,
  isDraftSourcePath,
  type DraftSourcePath,
  type DraftSourceType,
} from './draftSources';
import { FIELD_TYPES, REQUIREMENTS, type FieldType } from './templateTypes';

export { FIELD_TYPES, REQUIREMENTS, type FieldType, type Requirement } from './templateTypes';

// A regulator's notice template (F5 D2): the fields its form asks for, each
// with the law's words and citation, how Clockwork fills it, and which reports
// require it. Templates are rule data, transcribed from the primary texts.
// Drafting is deterministic (ADR-29): a value comes from a source, a mapping
// or a person, never from a model.

/** Field numbers as the law writes them ("2.4"), or a short slug. */
const fieldId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/);
const source = z.string().refine(isDraftSourcePath, { message: 'Unknown draft source.' });
const value = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);

const fillSchema = z.discriminatedUnion('kind', [
  /** The source's value as it is. */
  z.strictObject({
    kind: z.literal('source'),
    source,
    /**
     * How the form wants a number written: hours as `DD:HH:MM` text (DORA
     * 3.15–3.16), or an amount in thousands (DORA 4.13).
     */
    format: z.enum(['dd_hh_mm', 'thousands']).optional(),
  }),
  /** A fixed value per report, such as DORA 1.1 "type of submission". */
  z.strictObject({ kind: z.literal('by_report'), values: z.record(slug, value) }),
  /** The checklist tests met (F2), as the field's choices: DORA 2.5. */
  z.strictObject({ kind: z.literal('tests_met'), map: z.record(slug, slug) }),
  /** A source's values translated into the field's choices, e.g. sector tags to entity types. */
  z.strictObject({ kind: z.literal('mapped'), source, map: z.record(z.string(), slug) }),
  /**
   * A person writes it. The law's description always shows; guidance adds
   * practical help where it is worth it, and the sources to look at sit beside it.
   * `prefill` names a stable fact, such as the entity's LEI from the profile,
   * that fills it when known; unknown, the field is a person's to write as before.
   */
  z.strictObject({
    kind: z.literal('person'),
    prefill: source.optional(),
    guidance: z.string().min(1).max(500).optional(),
    look_at: z.array(source).max(10),
  }),
]);
export type FieldFill = z.infer<typeof fillSchema>;

const citationSchema = z.strictObject({
  id: slug,
  ref: z.string().min(1),
  url: z.url().optional(),
});

const fieldSchema = z.strictObject({
  id: fieldId,
  label: z.string().min(1).max(200),
  /** What the law asks for, close to its words. */
  description: z.string().min(1).max(1500),
  citation: slug,
  type: z.enum(FIELD_TYPES),
  choices: z
    .array(z.strictObject({ code: slug, label: z.string().min(1) }))
    .min(1)
    .optional(),
  /** A contact field may hold an email address or phone number (F5 D7). */
  contact: z.boolean().optional(),
  fill: fillSchema,
});
export type TemplateField = z.infer<typeof fieldSchema>;

const reportSchema = z.strictObject({
  id: slug,
  label: z.string().min(1),
  /** The regime's obligation kinds this report is the notice for. */
  obligation_kinds: z.array(slug).min(1),
  fields: z
    .array(
      z.strictObject({
        field: fieldId,
        required: z.enum(REQUIREMENTS),
        /** When a conditional field applies, in the law's words. */
        condition: z.string().min(1).max(500).optional(),
      }),
    )
    .min(1),
});
export type TemplateReport = z.infer<typeof reportSchema>;

export const templateSchema = z.strictObject({
  $schema: z.string().optional(),
  /** The regime this template serves, or `manual` for contractual notices. */
  regime: slug,
  version: z.string().regex(/^\d{4}\.\d{2}(\.\d+)?$/),
  name: z.string().min(1),
  // A contractual template cites the customer's own contract, which has no public link.
  citations: z.tuple([citationSchema], citationSchema),
  fields: z.array(fieldSchema).min(1),
  reports: z.array(reportSchema).min(1),
});
export type TemplateInput = z.input<typeof templateSchema>;
export type Template = z.output<typeof templateSchema>;

// Which source types can fill which field types as they are.
const FILLS: Record<FieldType, readonly DraftSourceType[]> = {
  text: ['text', 'number', 'text_list'],
  long_text: ['text', 'number', 'text_list'],
  datetime: ['datetime'],
  date: ['datetime'],
  number: ['number'],
  boolean: ['boolean'],
  choice: [],
  multi_choice: [],
  country_list: ['country_list'],
};
const CHOICE_TYPES: ReadonlySet<FieldType> = new Set(['choice', 'multi_choice']);

function fillProblems(field: TemplateField, reports: ReadonlySet<string>): string[] {
  const codes = new Set(field.choices?.map((choice) => choice.code) ?? []);
  const unknownCodes = (values: readonly string[]) =>
    values
      .filter((code) => !codes.has(code))
      .map((code) => `Field ${field.id} maps to "${code}", which is not one of its choices.`);
  const { fill } = field;
  const fits = (path: DraftSourcePath) => {
    const type = DRAFT_SOURCES[path].type;
    return FILLS[field.type].includes(type)
      ? []
      : [`Field ${field.id} is a ${field.type} field and cannot be filled from ${path} (${type}).`];
  };
  switch (fill.kind) {
    case 'source': {
      if (fill.format !== undefined) {
        const type = DRAFT_SOURCES[fill.source].type;
        const shaped = fill.format === 'dd_hh_mm' ? field.type === 'text' : field.type === 'number';
        return type === 'number' && shaped
          ? []
          : [`Field ${field.id} cannot format ${fill.source} as ${fill.format}.`];
      }
      return fits(fill.source);
    }
    case 'by_report':
      return Object.entries(fill.values).flatMap(([report, v]) => [
        ...(reports.has(report)
          ? []
          : [
              `Field ${field.id} has a value for report "${report}", which the template does not have.`,
            ]),
        ...(CHOICE_TYPES.has(field.type) ? unknownCodes([v].flat().map(String)) : []),
      ]);
    case 'tests_met':
    case 'mapped':
      return CHOICE_TYPES.has(field.type)
        ? unknownCodes(Object.values(fill.map))
        : [`Field ${field.id} maps to choices but is not a choice field.`];
    case 'person':
      return fill.prefill === undefined ? [] : fits(fill.prefill);
  }
}

/**
 * Cross-checks a parsed template: unique ids, known citations, choices exactly
 * on choice fields, fills that fit their field, and reports that list known
 * fields once each. Returns readable problems; empty when sound.
 */
export function checkTemplate(template: Template): string[] {
  const citations = new Set(template.citations.map((c) => c.id));
  const fieldIds = new Set(template.fields.map((f) => f.id));
  const reports = new Set(template.reports.map((r) => r.id));
  const problems: string[] = [];
  const dupFields = duplicates(template.fields.map((f) => f.id));
  if (dupFields.length > 0) problems.push(`Field ids must be unique: ${dupFields.join(', ')}.`);
  const dupReports = duplicates(template.reports.map((r) => r.id));
  if (dupReports.length > 0) problems.push(`Report ids must be unique: ${dupReports.join(', ')}.`);
  for (const field of template.fields) {
    if (!citations.has(field.citation)) {
      problems.push(
        `Field ${field.id} cites "${field.citation}", which the template does not list.`,
      );
    }
    if (CHOICE_TYPES.has(field.type) !== (field.choices !== undefined)) {
      problems.push(`Field ${field.id}: choices belong on choice fields, and only there.`);
    }
    problems.push(...fillProblems(field, reports));
  }
  for (const report of template.reports) {
    const listed = report.fields.map((f) => f.field);
    for (const id of listed.filter((id) => !fieldIds.has(id))) {
      problems.push(`Report ${report.id} lists field ${id}, which the template does not define.`);
    }
    for (const id of duplicates(listed)) {
      problems.push(`Report ${report.id} lists field ${id} more than once.`);
    }
  }
  return problems;
}

/** Parses and cross-checks a template document, throwing on the first problem found. */
export function parseTemplate(input: unknown): Template {
  const template = templateSchema.parse(input);
  const problems = checkTemplate(template);
  if (problems.length > 0)
    throw new Error(`Invalid template ${template.regime}: ${problems.join(' ')}`);
  return template;
}
