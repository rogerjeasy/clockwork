import Button from '@atlaskit/button/new';
import { ErrorMessage, Fieldset, HelperMessage, Label } from '@atlaskit/form';
import { Box, Stack } from '@atlaskit/primitives/compiled';
import Select from '@atlaskit/select';
import Textfield from '@atlaskit/textfield';
import { SETTINGS_COPY } from '../../copy';
import type { RegulatorDraft } from './model';

const C = SETTINGS_COPY.profile.form;

interface Option {
  readonly value: string;
  readonly label: string;
}

/**
 * The regulators an entity reports to (F1.1 P8): one set of fields for each
 * regime that applies, as the saved profile and the last review say, so the
 * form asks for exactly what the clocks need.
 */
export function RegulatorFields(props: {
  readonly slots: readonly { readonly key: string; readonly regime: string }[];
  readonly regulators: Readonly<Record<string, RegulatorDraft>>;
  readonly defaultZone: string;
  readonly zones: readonly Option[];
  readonly problems: Readonly<Record<string, 'required' | 'short_too_long'>>;
  readonly onChange: (regulators: Readonly<Record<string, RegulatorDraft>>) => void;
}) {
  const { regulators } = props;
  if (props.slots.length === 0) {
    return <HelperMessage>{C.regulatorsHelp}</HelperMessage>;
  }
  const update = (key: string, patch: Partial<RegulatorDraft> | null) => {
    const others = Object.entries(regulators).filter(([other]) => other !== key);
    const current = regulators[key] ?? { name: '', shortName: '', zone: props.defaultZone };
    props.onChange(
      Object.fromEntries(patch === null ? others : [...others, [key, { ...current, ...patch }]]),
    );
  };
  return (
    <Stack space="space.150">
      <HelperMessage>{C.regulatorsHelp}</HelperMessage>
      {props.slots.map(({ key, regime }) => {
        const regulator = regulators[key];
        const problem = props.problems[key];
        const id = `regulator-${key}`;
        return (
          <Fieldset key={key} legend={C.regulatorFor(regime)}>
            <Stack space="space.100">
              {regulator === undefined ? (
                <Box>
                  <Button
                    onClick={() => {
                      update(key, {});
                    }}
                  >
                    {C.addRegulator}
                  </Button>
                </Box>
              ) : (
                <>
                  <Stack space="space.050">
                    <Label htmlFor={`${id}-name`}>{C.regulatorName}</Label>
                    <Textfield
                      id={`${id}-name`}
                      value={regulator.name}
                      isInvalid={problem !== undefined && regulator.name.trim() === ''}
                      onChange={(event) => {
                        update(key, { name: event.currentTarget.value });
                      }}
                    />
                  </Stack>
                  <Stack space="space.050">
                    <Label htmlFor={`${id}-short`}>{C.regulatorShort}</Label>
                    <Textfield
                      id={`${id}-short`}
                      value={regulator.shortName}
                      isInvalid={problem !== undefined}
                      onChange={(event) => {
                        update(key, { shortName: event.currentTarget.value });
                      }}
                    />
                  </Stack>
                  <Stack space="space.050">
                    <Label htmlFor={`${id}-zone`}>{C.regulatorZone}</Label>
                    <Select<Option>
                      inputId={`${id}-zone`}
                      options={props.zones}
                      value={props.zones.find((zone) => zone.value === regulator.zone) ?? null}
                      onChange={(option) => {
                        update(key, { zone: option?.value ?? '' });
                      }}
                    />
                  </Stack>
                  {problem !== undefined && (
                    <ErrorMessage>
                      {problem === 'short_too_long' ? C.shortTooLong : C.regulatorIncomplete}
                    </ErrorMessage>
                  )}
                  <Box>
                    <Button
                      appearance="subtle"
                      onClick={() => {
                        update(key, null);
                      }}
                    >
                      {C.removeRegulator(regime)}
                    </Button>
                  </Box>
                </>
              )}
            </Stack>
          </Fieldset>
        );
      })}
    </Stack>
  );
}
