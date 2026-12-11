import { Checkbox } from '@atlaskit/checkbox';
import { CharacterCounter, Fieldset, HelperMessage, Label } from '@atlaskit/form';
import { Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { ClassifyView, FactEntryInput } from '@clockwork/shared';
import type { IncidentFactPath } from '@clockwork/shared/rules';
import { useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { CLASSIFY_COPY, PANEL_COPY } from '../../copy';
import { definitionOf, formatValue, parseNumber } from './format';

const C = CLASSIFY_COPY;
const D = C.dialog;

type Mode = 'value' | 'unknown' | 'derived';

// The longest text a fact value may hold (factValueSchema in shared).
const FREE_TEXT_MAX = 64;

type Definition = ReturnType<typeof definitionOf>;

/** The entry the form describes, or null while the value is incomplete or not valid. */
function entryOf(
  mode: Mode,
  definition: Definition,
  raw: { text: string; choice: string; set: readonly string[] },
  locale: string,
): FactEntryInput | null {
  if (mode !== 'value') return { kind: mode };
  switch (definition.type) {
    case 'boolean':
      return raw.choice === '' ? null : { kind: 'value', value: raw.choice === 'yes' };
    case 'number': {
      const value = parseNumber(raw.text, locale);
      if (value === null) return null;
      if (definition.unit === 'count' && !Number.isInteger(value)) return null;
      if (definition.unit === 'percent' && value > 100) return null;
      return { kind: 'value', value };
    }
    case 'text':
      if (definition.freeText) {
        const text = raw.text.trim();
        return text === '' || text.length > FREE_TEXT_MAX ? null : { kind: 'value', value: text };
      }
      return raw.choice === '' ? null : { kind: 'value', value: raw.choice };
    case 'text_set':
      return { kind: 'value', value: [...raw.set] };
  }
}

function startingValues(fact: ClassifyView['facts'][number] | undefined, locale: string) {
  const value = fact?.value ?? null;
  const mode: Mode = fact?.source.kind === 'unknown' && fact.source.forced ? 'unknown' : 'value';
  return {
    mode,
    text:
      typeof value === 'number'
        ? new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(value)
        : typeof value === 'string'
          ? value
          : '',
    choice:
      typeof value === 'boolean' ? (value ? 'yes' : 'no') : typeof value === 'string' ? value : '',
    set: Array.isArray(value) ? value : [],
  };
}

/** Enters, clears or marks unknown one checklist fact (F2 D9, D19). */
export default function FactDialog(props: {
  readonly view: ClassifyView;
  readonly path: IncidentFactPath;
  readonly entityId: string | null;
  readonly onClose: () => void;
  readonly onDone: (view: ClassifyView, notice: string) => void;
}) {
  const { locale } = usePlatformContext();
  const definition = definitionOf(props.path);
  const entity = props.view.entities.find((candidate) => candidate.id === props.entityId);
  // Opens on what is recorded now, so a correction starts from the current value.
  const current = props.view.facts.find(
    (fact) => fact.path === props.path && fact.entityId === props.entityId,
  );
  const initial = startingValues(current, locale);
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [text, setText] = useState(initial.text);
  const [choice, setChoice] = useState(initial.choice);
  const [set, setSet] = useState<readonly string[]>(initial.set);
  const [note, setNote] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.facts.record');
  const entry = entryOf(mode, definition, { text, choice, set }, locale);
  const shown =
    entry === null
      ? '—'
      : entry.kind === 'value'
        ? formatValue(props.path, entry.value, 'exact', locale)
        : entry.kind === 'unknown'
          ? D.unknown
          : D.derived;
  const choices =
    definition.type === 'boolean'
      ? [
          { value: 'yes', label: C.yes },
          { value: 'no', label: C.no },
        ]
      : (definition.options ?? []).map((option) => ({ value: option.id, label: option.label }));

  return (
    <ConfirmLegalAction
      title={definition.label}
      confirmLabel={D.confirm}
      canConfirm={entry !== null && note.length <= 500}
      onClose={props.onClose}
      onConfirm={async () => {
        if (entry === null) return null;
        const envelope = await run({
          path: props.path,
          entityId: props.entityId,
          entry,
          note: note.trim() === '' ? null : note.trim(),
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, PANEL_COPY.done.fact);
        return null;
      }}
      record={[
        { label: definition.label, value: entity ? D.entity(entity.name) : C.incident },
        { label: D.recordValue, value: shown },
      ]}
    >
      <Stack space="space.200">
        <Text color="color.text.subtle">{definition.help}</Text>
        <Fieldset legend={D.choose}>
          <RadioGroup
            name="cw-fact-mode"
            value={mode}
            options={[
              { value: 'value', label: D.value },
              { value: 'unknown', label: D.unknown },
              { value: 'derived', label: D.derived },
            ]}
            onChange={(event) => {
              setMode(event.currentTarget.value as Mode);
            }}
          />
        </Fieldset>
        {mode === 'value' && definition.type === 'number' && (
          <Stack space="space.050">
            <Label htmlFor="cw-fact-number">{D.number(definition.unit ?? 'count')}</Label>
            <Textfield
              id="cw-fact-number"
              inputMode="decimal"
              value={text}
              onChange={(event) => {
                setText(event.currentTarget.value);
              }}
            />
          </Stack>
        )}
        {mode === 'value' && definition.freeText && (
          <Stack space="space.050">
            <Label htmlFor="cw-fact-text">{D.freeText}</Label>
            <Textfield
              id="cw-fact-text"
              value={text}
              onChange={(event) => {
                setText(event.currentTarget.value);
              }}
            />
            <CharacterCounter
              currentValue={text.trim()}
              maxCharacters={FREE_TEXT_MAX}
              inputId="cw-fact-text"
            />
          </Stack>
        )}
        {mode === 'value' &&
          (definition.type === 'boolean' ||
            (definition.type === 'text' && !definition.freeText)) && (
            <Fieldset legend={D.recordValue}>
              <RadioGroup
                name="cw-fact-choice"
                value={choice}
                options={choices}
                onChange={(event) => {
                  setChoice(event.currentTarget.value);
                }}
              />
            </Fieldset>
          )}
        {mode === 'value' && definition.type === 'text_set' && (
          <Fieldset legend={D.recordValue}>
            {choices.map((option) => (
              <Checkbox
                key={option.value}
                label={option.label}
                isChecked={set.includes(option.value)}
                onChange={() => {
                  setSet((current) =>
                    current.includes(option.value)
                      ? current.filter((id) => id !== option.value)
                      : [...current, option.value],
                  );
                }}
              />
            ))}
          </Fieldset>
        )}
        <Stack space="space.050">
          <Label htmlFor="cw-fact-note">{D.note}</Label>
          <TextArea
            id="cw-fact-note"
            value={note}
            onChange={(event) => {
              setNote(event.currentTarget.value);
            }}
          />
          <CharacterCounter currentValue={note} maxCharacters={500} inputId="cw-fact-note" />
          <HelperMessage>{D.noteHelp}</HelperMessage>
        </Stack>
      </Stack>
    </ConfirmLegalAction>
  );
}
