import { isUnanswered, type DraftFieldView, type DraftsView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { DRAFTS_COPY } from '../../copy';

const F = DRAFTS_COPY.field;

type Selected = NonNullable<DraftsView['selected']>;

/** A field's value in words: dates in the user's zone with UTC, choices by label. */
export function formatDraftValue(
  field: Pick<DraftFieldView, 'type' | 'choices'>,
  value: DraftFieldView['value'],
  zone: string,
  locale: string,
): string {
  if (value === null) return F.empty;
  const label = (code: string) => field.choices?.find((c) => c.code === code)?.label ?? code;
  if (typeof value === 'boolean') return value ? F.yes : F.no;
  if (typeof value === 'number') return new Intl.NumberFormat(locale).format(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return F.empty;
    return field.type === 'multi_choice' ? value.map(label).join('; ') : value.join(', ');
  }
  if (field.type === 'datetime') return formatDual(value, zone);
  if (field.type === 'choice') return label(value);
  return value;
}

/** Where a field's value came from, or what it still needs, in one line. */
export function originText(field: DraftFieldView): string {
  switch (field.origin) {
    case 'filled':
      return field.sources.length > 0
        ? F.from(field.sources.map((s) => s.label).join(', '))
        : F.setByForm;
    case 'edited':
      return F.edited;
    case 'person':
      return field.value === null ? F.toWrite : F.written;
    case 'missing': {
      const where = [...new Set(field.missing.map((s) => DRAFTS_COPY.supplyAt[s.supplyAt]))];
      return where.length > 0 ? F.missing(where.join(', ')) : F.missingTemplate;
    }
  }
}

/** Required fields with no value yet: what still stands between the draft and a complete notice. */
export function requiredMissing(selected: Selected): number {
  return selected.fields.filter((f) => f.required === 'mandatory' && isUnanswered(f.value)).length;
}

/** A value counted from awareness that moves with the clock until resolution (duration so far). */
export function movesWithClock(field: DraftFieldView): boolean {
  return (
    field.origin === 'filled' && field.sources.some((s) => s.path === 'fact.incident.durationHours')
  );
}

/** The fields Refill leaves as people wrote or edited them. */
export function keptByRefill(selected: Selected): readonly DraftFieldView[] {
  return selected.fields.filter(
    (f) => (f.origin === 'edited' || f.origin === 'person') && f.value !== null,
  );
}

/** A field's name as the form numbers it ("2.4 Description"), or its label where the form has no numbers. */
export function fieldName(field: Pick<DraftFieldView, 'id' | 'label'>): string {
  return /^\d+(\.\d+)*$/.test(field.id) ? `${field.id} ${field.label}` : field.label;
}
