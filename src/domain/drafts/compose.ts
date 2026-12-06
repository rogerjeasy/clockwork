import type { TemplateField } from '@clockwork/shared/rules';
import { isUtcInstant } from '@clockwork/shared/time';
import { canonicalJson } from '../evidence/chain';
import type { DraftField, DraftValue, DraftVersion, FieldOrigin } from './draft';
import type { FilledField } from './fill';

/** A field as the Drafts tab shows it: the saved value, or the fresh fill before any save. */
export interface ComposerField extends Omit<FilledField, 'value' | 'origin' | 'sources'> {
  readonly value: DraftValue | null;
  readonly origin: FieldOrigin;
  readonly sources: readonly string[];
  /** For a filled field: what the facts give now, when that differs from the saved value. */
  readonly changedSince: { readonly fresh: DraftValue | null } | null;
  /** What Clockwork fills today, which Refill applies. */
  readonly fresh: FilledField;
}

const isList = (value: DraftValue): value is readonly string[] => Array.isArray(value);
const same = (a: DraftValue | null, b: DraftValue | null) => canonicalJson(a) === canonicalJson(b);
const BY_PERSON: ReadonlySet<FieldOrigin> = new Set(['edited', 'person']);

/**
 * The latest saved version merged with a fresh fill (F5 D5): what a person
 * wrote or edited stays; a saved filled value stays too, marked when the facts
 * now give something else; a field the saved version lacks shows the fresh fill.
 */
export function compose(
  filled: readonly FilledField[],
  saved: DraftVersion | null,
  /** Sources that move with the clock, such as duration so far: never "changed", only refilled. */
  moving: ReadonlySet<string> = new Set(),
): ComposerField[] {
  return filled.map((fresh) => {
    const stored = saved?.fields[fresh.fieldId];
    // A value a template update no longer accepts is not shown as if it still fitted.
    const fits =
      stored?.value === null ||
      stored === undefined ||
      valueProblem(fresh.definition, stored.value) === null;
    // A person's field saved empty takes the profile's fact once there is one
    // (a prefill, such as the LEI): nobody wrote anything there to keep.
    const unwritten = stored?.origin === 'person' && stored.value === null;
    if (!stored || !fits || unwritten) return { ...fresh, changedSince: null, fresh };
    const clockDriven = fresh.sources.length > 0 && fresh.sources.every((s) => moving.has(s));
    const changedSince =
      !BY_PERSON.has(stored.origin) && !clockDriven && !same(stored.value, fresh.value)
        ? { fresh: fresh.value }
        : null;
    return {
      ...fresh,
      value: stored.value,
      origin: stored.origin,
      sources: stored.sources,
      changedSince,
      fresh,
    };
  });
}

type FieldShape = Pick<TemplateField, 'type' | 'fill' | 'choices'>;

const TEXT_LIMIT = { text: 500, long_text: 10_000 } as const;
const COUNTRY = /^[A-Z]{2}$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Why a value does not fit its field, in words a person can act on; null when it fits. */
export function valueProblem(
  field: Pick<TemplateField, 'type' | 'choices'>,
  value: DraftValue,
): string | null {
  const codes = new Set(field.choices?.map((c) => c.code) ?? []);
  switch (field.type) {
    case 'text':
    case 'long_text':
      if (typeof value !== 'string') return 'Enter text.';
      return value.length > TEXT_LIMIT[field.type]
        ? `This is too long: at most ${String(TEXT_LIMIT[field.type])} characters.`
        : null;
    case 'datetime':
      return typeof value === 'string' && isUtcInstant(value) ? null : 'Enter a date and time.';
    case 'date':
      return typeof value === 'string' && DATE.test(value) ? null : 'Enter a date as YYYY-MM-DD.';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? null : 'Enter a number.';
    case 'boolean':
      return typeof value === 'boolean' ? null : 'Answer yes or no.';
    case 'choice':
      return typeof value === 'string' && codes.has(value)
        ? null
        : 'Pick one of the choices offered.';
    case 'multi_choice':
      return isList(value) &&
        new Set(value).size === value.length &&
        value.every((v) => codes.has(v))
        ? null
        : 'Pick from the choices offered, each once.';
    case 'country_list':
      return isList(value) && value.every((v) => COUNTRY.test(v))
        ? null
        : 'Enter country codes such as IE or DE.';
  }
}

/** Choices in the order the form lists them, whatever order they were ticked in. */
function inChoiceOrder(shape: FieldShape, value: DraftValue): DraftValue {
  const order = shape.choices?.map((c) => c.code);
  return order && isList(value) ? order.filter((code) => value.includes(code)) : value;
}

/**
 * The fields of the version a save writes (F5 D5): what is shown, refilled
 * where Clockwork fills it when asked, then the person's edits. A cleared edit
 * goes back to Clockwork's fill; a cleared person's field is empty again.
 * An edit that does not fit returns the problem instead.
 */
export function applyEdits(
  view: readonly ComposerField[],
  fields: Readonly<Record<string, FieldShape>>,
  edits: Readonly<Record<string, DraftValue | null>>,
  refill: boolean,
): { readonly fields: Record<string, DraftField> } | { readonly problem: string } {
  const result: Record<string, DraftField> = {};
  const fromFresh = (fresh: FilledField): DraftField => ({
    value: fresh.value,
    origin: fresh.origin,
    sources: fresh.sources,
  });
  for (const field of view) {
    result[field.fieldId] =
      refill && !BY_PERSON.has(field.origin)
        ? fromFresh(field.fresh)
        : { value: field.value, origin: field.origin, sources: field.sources };
  }
  for (const [fieldId, value] of Object.entries(edits)) {
    const shown = view.find((f) => f.fieldId === fieldId);
    const shape = fields[fieldId];
    if (!shown || !shape) return { problem: `This notice has no field ${fieldId}.` };
    // Written where Clockwork fills nothing, it is the person's; over a filled value, an edit.
    const byPerson = shown.fresh.origin === 'person';
    if (value === null) {
      // Cleared, it goes back to Clockwork's fill, which is empty for a person's field.
      result[fieldId] = fromFresh(shown.fresh);
      continue;
    }
    const problem = valueProblem(shape, value);
    if (problem) return { problem: `Field ${fieldId}: ${problem}` };
    result[fieldId] = {
      value: inChoiceOrder(shape, value),
      origin: byPerson ? 'person' : 'edited',
      sources: [],
    };
  }
  return { fields: result };
}
