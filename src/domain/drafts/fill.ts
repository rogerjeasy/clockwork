import { isUnanswered } from '@clockwork/shared';
import type {
  DraftSourcePath,
  Requirement,
  Template,
  TemplateField,
  TemplateReport,
} from '@clockwork/shared/rules';
import type { DraftValue } from './draft';

export interface FillInput {
  readonly template: Template;
  readonly report: TemplateReport;
  /** What Clockwork knows about the incident; an absent source is unknown, never guessed. */
  readonly sources: ReadonlyMap<DraftSourcePath, DraftValue>;
}

export interface FilledField {
  readonly fieldId: string;
  /** The template field it fills: the law's words, type and choices. */
  readonly definition: TemplateField;
  readonly required: Requirement;
  readonly condition: string | null;
  readonly value: DraftValue | null;
  /** `filled` from what Clockwork knows, `person` to be written, `missing` until a source is known. */
  readonly origin: 'filled' | 'person' | 'missing';
  readonly sources: readonly DraftSourcePath[];
  /** The unknown sources that would fill it, so the UI can say where to supply them. */
  readonly missing: readonly DraftSourcePath[];
  /** For a person's field: the sources shown beside it. */
  readonly lookAt: readonly DraftSourcePath[];
}

type Fill = Pick<FilledField, 'value' | 'origin' | 'sources' | 'missing'>;

const TESTS_MET: DraftSourcePath = 'checklist.testsMet';
// An empty list or blank text answers nothing: the field stays missing (F5 §4).
const isEmpty = (value: DraftValue) => isUnanswered(value);
const filled = (value: DraftValue, sources: readonly DraftSourcePath[]): Fill => ({
  value,
  origin: 'filled',
  sources,
  missing: [],
});
const missingOf = (missing: readonly DraftSourcePath[]): Fill => ({
  value: null,
  origin: 'missing',
  sources: [],
  missing,
});

/** Hours as `DD:HH:MM`, rounded to the minute (DORA ITS 2025/302, fields 3.15–3.16). */
export function formatHours(hours: number): string {
  const minutes = Math.round(hours * 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 1440))}:${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

/** A source's value as the field holds it. */
function asField(field: TemplateField, value: DraftValue, format: string | undefined): DraftValue {
  if (format === 'dd_hh_mm') return formatHours(Number(value));
  // The form asks for thousands of the reporting currency ("2,5 instead of EUR 2 500").
  if (format === 'thousands') return Math.round(Number(value)) / 1000;
  if ((field.type === 'text' || field.type === 'long_text') && typeof value !== 'string') {
    return Array.isArray(value) ? value.join(', ') : String(value);
  }
  return value;
}

/** Codes in the field's own choice order, each once; one for a single choice. */
function toChoices(field: TemplateField, codes: readonly string[]): DraftValue | null {
  const ordered = (field.choices ?? []).map((c) => c.code).filter((code) => codes.includes(code));
  if (field.type === 'multi_choice') return ordered;
  return ordered[0] ?? null;
}

function fillField(field: TemplateField, input: FillInput): Fill {
  const { fill } = field;
  const known = (path: DraftSourcePath) => input.sources.get(path);
  switch (fill.kind) {
    case 'source': {
      const value = known(fill.source);
      return value === undefined || isEmpty(value)
        ? missingOf([fill.source])
        : filled(asField(field, value, fill.format), [fill.source]);
    }
    case 'by_report': {
      const value = fill.values[input.report.id];
      return value === undefined ? missingOf([]) : filled(value, []);
    }
    case 'tests_met':
    case 'mapped': {
      const path = fill.kind === 'mapped' ? fill.source : TESTS_MET;
      const value = known(path);
      if (value === undefined) return missingOf([path]);
      const codes = [value]
        .flat()
        .map(String)
        .flatMap((v) => {
          const code = fill.map[v];
          return code === undefined ? [] : [code];
        });
      const choice = toChoices(field, codes);
      return choice === null || isEmpty(choice) ? missingOf([path]) : filled(choice, [path]);
    }
    case 'person': {
      // A stable fact, such as the entity's LEI, starts the field when the profile has it;
      // without it the field is the person's to write, never flagged as missing.
      const value = fill.prefill === undefined ? undefined : known(fill.prefill);
      return fill.prefill === undefined || value === undefined || isEmpty(value)
        ? { value: null, origin: 'person', sources: [], missing: [] }
        : filled(asField(field, value, undefined), [fill.prefill]);
    }
  }
}

/**
 * Fills a report's fields from what Clockwork knows (F5 D1): a value from a
 * source, the report itself, the checklist or a mapping, each naming its
 * sources; a person's field left to them with what to look at; anything
 * unknown flagged as missing with the sources that would fill it. Pure.
 */
export function fillReport(input: FillInput): FilledField[] {
  // In the template's order, which is the form's; fields this report does not ask for are left out.
  const entries = new Map(input.report.fields.map((entry) => [entry.field, entry]));
  return input.template.fields.flatMap((field): FilledField[] => {
    const entry = entries.get(field.id);
    if (!entry) return [];
    return [
      {
        fieldId: field.id,
        definition: field,
        required: entry.required,
        condition: entry.condition ?? null,
        ...fillField(field, input),
        lookAt: field.fill.kind === 'person' ? field.fill.look_at : [],
      },
    ];
  });
}
