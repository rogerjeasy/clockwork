import { ErrorMessage, HelperMessage, Label } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import Select from '@atlaskit/select';
import Textfield from '@atlaskit/textfield';

/** A choice in a single select. */
export interface Option {
  readonly value: string;
  readonly label: string;
}

/** A labelled text field with its help or its error, both tied to it for assistive technology. */
export function TextInput(props: {
  readonly id: string;
  readonly label: string;
  readonly help?: string;
  readonly value: string;
  readonly inputMode?: 'decimal' | 'email' | 'tel';
  readonly onChange: (value: string) => void;
  readonly error?: string | false | undefined;
}) {
  const error = props.error === false ? undefined : props.error;
  return (
    <Stack space="space.050">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Textfield
        id={props.id}
        value={props.value}
        isInvalid={error !== undefined}
        aria-describedby={`${props.id}-help`}
        {...(props.inputMode && { inputMode: props.inputMode })}
        onChange={(event) => {
          props.onChange(event.currentTarget.value);
        }}
      />
      <span id={`${props.id}-help`}>
        {error !== undefined ? (
          <ErrorMessage>{error}</ErrorMessage>
        ) : (
          props.help !== undefined && <HelperMessage>{props.help}</HelperMessage>
        )}
      </span>
    </Stack>
  );
}

/** A labelled single select with its help or its error. */
export function Choice(props: {
  readonly id: string;
  readonly label: string;
  readonly help?: string;
  readonly options: readonly Option[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly error?: string | false | undefined;
  /** Said when typing matches no option. */
  readonly noMatch?: string;
  readonly isDisabled?: boolean;
}) {
  const error = props.error === false ? undefined : props.error;
  const selected = props.options.find((option) => option.value === props.value) ?? null;
  return (
    <Stack space="space.050">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Select<Option>
        inputId={props.id}
        options={props.options}
        value={selected}
        isInvalid={error !== undefined}
        isDisabled={props.isDisabled === true}
        noOptionsMessage={() => props.noMatch ?? null}
        onChange={(option) => {
          props.onChange(option?.value ?? '');
        }}
      />
      {error !== undefined ? (
        <ErrorMessage>{error}</ErrorMessage>
      ) : (
        props.help !== undefined && <HelperMessage>{props.help}</HelperMessage>
      )}
    </Stack>
  );
}
