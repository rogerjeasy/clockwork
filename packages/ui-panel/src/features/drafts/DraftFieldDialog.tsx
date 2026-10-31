import { Checkbox } from '@atlaskit/checkbox';
import { Fieldset, Label } from '@atlaskit/form';
import { Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { DraftFieldView, DraftsView } from '@clockwork/shared';
import { useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { DRAFTS_COPY } from '../../copy';
import { DueTimeFields, toUtc } from '../board/dialogs/DueTimeFields';
import { parseNumber } from '../classify/format';
import { fieldName, formatDraftValue } from './format';

const C = DRAFTS_COPY;
const D = C.dialog;

type Value = DraftFieldView['value'];
interface Raw {
  readonly text: string;
  readonly date: string;
  readonly time: string;
  readonly choice: string;
  readonly set: readonly string[];
}

/** The value the inputs describe; undefined while incomplete or not valid. */
function valueOf(field: DraftFieldView, raw: Raw, zone: string, locale: string): Value | undefined {
  switch (field.type) {
    case 'text':
    case 'long_text':
      return raw.text.trim() === '' ? null : raw.text;
    case 'date':
      return raw.date === '' ? null : raw.date;
    case 'datetime':
      if (raw.date === '' && raw.time === '') return null;
      return toUtc(raw.date, raw.time, zone) ?? undefined;
    case 'number':
      if (raw.text.trim() === '') return null;
      return parseNumber(raw.text, locale) ?? undefined;
    case 'boolean':
    case 'choice':
      if (raw.choice === '') return null;
      return field.type === 'boolean' ? raw.choice === 'yes' : raw.choice;
    case 'multi_choice':
      return [...raw.set];
    case 'country_list': {
      const codes = raw.text
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((c) => c.toUpperCase());
      return codes.every((c) => /^[A-Z]{2}$/.test(c)) ? codes : undefined;
    }
  }
}

function startingRaw(field: DraftFieldView | undefined, zone: string, locale: string): Raw {
  if (!field) return { text: '', date: '', time: '', choice: '', set: [] };
  const { value } = field;
  const local =
    field.type === 'datetime' && typeof value === 'string'
      ? new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' })
          .format(new Date(value))
          .split(' ')
      : ['', ''];
  return {
    text:
      typeof value === 'string' && field.type !== 'choice'
        ? value
        : typeof value === 'number'
          ? new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 }).format(
              value,
            )
          : Array.isArray(value) && field.type === 'country_list'
            ? value.join(', ')
            : '',
    date: field.type === 'date' && typeof value === 'string' ? value : (local[0] ?? ''),
    time: local[1] ?? '',
    choice:
      typeof value === 'boolean'
        ? value
          ? 'yes'
          : 'no'
        : field.type === 'choice' && typeof value === 'string'
          ? value
          : '',
    set: Array.isArray(value) && field.type === 'multi_choice' ? value : [],
  };
}

/** Edits one field of a notice and saves a new version (F5 D4, D8). */
export default function DraftFieldDialog(props: {
  readonly view: DraftsView;
  readonly fieldId: string;
  readonly onClose: () => void;
  readonly onDone: (view: DraftsView, notice: string) => void;
}) {
  const { timezone, locale } = usePlatformContext();
  const selected = props.view.selected;
  const field = selected?.fields.find((f) => f.id === props.fieldId);
  const [raw, setRaw] = useState<Raw>(() => startingRaw(field, timezone, locale));
  const [useFilled, setUseFilled] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.drafts.save');
  if (!selected || !field) return null;
  const show = (v: Value) => formatDraftValue(field, v, timezone, locale);
  // A field Clockwork fills can go back to its value once a person has edited it.
  const canUseFilled = field.origin === 'edited';
  const value = useFilled ? null : valueOf(field, raw, timezone, locale);
  const update = (patch: Partial<Raw>) => {
    setRaw((current) => ({ ...current, ...patch }));
  };
  const nextVersion = (selected.version?.number ?? 0) + 1;

  return (
    <ConfirmLegalAction
      title={fieldName(field)}
      confirmLabel={D.confirm}
      canConfirm={
        value !== undefined && (useFilled || JSON.stringify(value) !== JSON.stringify(field.value))
      }
      onClose={props.onClose}
      onConfirm={async () => {
        if (value === undefined) return null;
        const envelope = await run({
          obligationKey: selected.obligationKey,
          basedOn: selected.version?.number ?? null,
          edits: { [field.id]: value },
          refill: false,
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        const saved = envelope.data.selected?.version?.number ?? nextVersion;
        props.onDone(envelope.data, C.done.saved(saved));
        return null;
      }}
      record={[
        { label: D.recordField, value: fieldName(field) },
        {
          label: D.recordValue,
          // Clearing a value Clockwork fills goes back to its fill rather than leaving it blank.
          value:
            useFilled || (value === null && field.origin !== 'person')
              ? D.backToFilled
              : show(value ?? null),
        },
        { label: D.recordVersion, value: D.nextVersion(nextVersion) },
      ]}
    >
      <Stack space="space.200">
        <Stack space="space.050">
          <Text as="p" weight="medium">
            {D.law}
          </Text>
          <Text as="p" color="color.text.subtle">
            {field.description}
          </Text>
          {field.condition !== null && (
            <Text as="p" size="small" color="color.text.subtle">
              {C.field.onlyWhen(field.condition)}
            </Text>
          )}
        </Stack>
        {field.guidance !== null && (
          <Stack space="space.050">
            <Text as="p" weight="medium">
              {D.guidance}
            </Text>
            <Text as="p">{field.guidance}</Text>
          </Stack>
        )}
        {field.lookAt.length > 0 && (
          <Stack space="space.050">
            <Text as="p" weight="medium">
              {D.lookAt}
            </Text>
            {field.lookAt.map((source) => (
              <Text key={source.path} as="p" size="small">
                {`${source.label}: ${formatDraftValue({ type: 'text' }, source.value, timezone, locale)}`}
              </Text>
            ))}
          </Stack>
        )}
        {canUseFilled && field.changedSince === null && (
          <Fieldset legend={D.value}>
            <RadioGroup
              name="cw-draft-mode"
              value={useFilled ? 'filled' : 'value'}
              options={[
                { value: 'value', label: D.enterValue },
                { value: 'filled', label: D.useFilledPlain },
              ]}
              onChange={(event) => {
                setUseFilled(event.currentTarget.value === 'filled');
              }}
            />
          </Fieldset>
        )}
        {!useFilled && <FieldInput field={field} raw={raw} zone={timezone} update={update} />}
      </Stack>
    </ConfirmLegalAction>
  );
}

function FieldInput(props: {
  readonly field: DraftFieldView;
  readonly raw: Raw;
  readonly zone: string;
  readonly update: (patch: Partial<Raw>) => void;
}) {
  const { field, raw, update } = props;
  const id = 'cw-draft-value';
  switch (field.type) {
    case 'text':
    case 'number':
    case 'country_list':
      return (
        <Stack space="space.050">
          <Label htmlFor={id}>
            {field.type === 'country_list'
              ? D.countries
              : field.type === 'number'
                ? D.number
                : D.value}
          </Label>
          <Textfield
            id={id}
            value={raw.text}
            {...(field.type === 'number' && { inputMode: 'decimal' as const })}
            onChange={(event) => {
              update({ text: event.currentTarget.value });
            }}
          />
        </Stack>
      );
    case 'long_text':
      return (
        <Stack space="space.050">
          <Label htmlFor={id}>{D.value}</Label>
          <TextArea
            id={id}
            value={raw.text}
            minimumRows={6}
            maxHeight="40vh"
            resize="vertical"
            onChange={(event) => {
              update({ text: event.currentTarget.value });
            }}
          />
        </Stack>
      );
    case 'date':
    case 'datetime':
      return (
        <DueTimeFields
          idPrefix={id}
          zone={props.zone}
          date={raw.date}
          time={field.type === 'date' ? '00:00' : raw.time}
          onDate={(date) => {
            update({ date });
          }}
          onTime={(time) => {
            update({ time });
          }}
        />
      );
    case 'boolean':
    case 'choice':
      return (
        <Fieldset legend={D.choices}>
          <RadioGroup
            name={id}
            value={raw.choice}
            options={
              field.type === 'boolean'
                ? [
                    { value: 'yes', label: C.field.yes },
                    { value: 'no', label: C.field.no },
                  ]
                : (field.choices ?? []).map((c) => ({ value: c.code, label: c.label }))
            }
            onChange={(event) => {
              update({ choice: event.currentTarget.value });
            }}
          />
        </Fieldset>
      );
    case 'multi_choice':
      return (
        <Fieldset legend={D.choices}>
          <Stack space="space.050">
            {(field.choices ?? []).map((c) => (
              <Checkbox
                key={c.code}
                label={c.label}
                isChecked={raw.set.includes(c.code)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  update({
                    set: checked ? [...raw.set, c.code] : raw.set.filter((code) => code !== c.code),
                  });
                }}
              />
            ))}
          </Stack>
        </Fieldset>
      );
  }
}
