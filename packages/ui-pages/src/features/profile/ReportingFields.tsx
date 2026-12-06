import { Fieldset, HelperMessage } from '@atlaskit/form';
import { Stack } from '@atlaskit/primitives/compiled';
import { SETTINGS_COPY } from '../../copy';
import { TextInput } from '../fields';
import {
  CONTACT_SLOTS,
  type ContactDraft,
  type ContactField,
  type ContactSlot,
  type ReportingDraft,
  type ReportingProblems,
} from './reporting';

const C = SETTINGS_COPY.profile.form;

const CONTACT_FIELDS: readonly {
  readonly field: ContactField;
  readonly inputMode?: 'email' | 'tel';
}[] = [
  { field: 'name' },
  { field: 'email', inputMode: 'email' },
  { field: 'phone', inputMode: 'tel' },
];

/**
 * What every notice asks about the entity (F1, 6 Dec 2026): its LEI, the
 * currency it reports in and the two people regulators call. Notices start
 * from them, so nobody retypes them under a deadline.
 */
export function ReportingFields(props: {
  readonly draft: ReportingDraft;
  /** Shown once the editor has tried to review. */
  readonly problems: ReportingProblems;
  readonly onChange: (patch: Partial<ReportingDraft>) => void;
}) {
  const { draft, problems } = props;
  const contact = (slot: ContactSlot, patch: Partial<ContactDraft>) => {
    props.onChange({
      contacts: { ...draft.contacts, [slot]: { ...draft.contacts[slot], ...patch } },
    });
  };
  return (
    <Stack space="space.200">
      <TextInput
        id="entity-lei"
        label={C.lei}
        help={C.leiHelp}
        value={draft.lei}
        onChange={(lei) => {
          props.onChange({ lei });
        }}
        error={problems.lei && C.leiInvalid}
      />
      <TextInput
        id="entity-currency"
        label={C.currency}
        help={C.currencyHelp}
        value={draft.reportingCurrency}
        onChange={(reportingCurrency) => {
          props.onChange({ reportingCurrency });
        }}
        error={problems.reportingCurrency && C.currencyInvalid}
      />
      <Stack space="space.100">
        <HelperMessage>{C.contactsHelp}</HelperMessage>
        {CONTACT_SLOTS.map((slot) => (
          <Fieldset key={slot} legend={C.contact[slot]}>
            <Stack space="space.100">
              {CONTACT_FIELDS.map(({ field, inputMode }) => {
                const problem = problems.contacts?.[slot]?.[field];
                return (
                  <TextInput
                    key={field}
                    id={`contact-${slot}-${field}`}
                    label={C.contactField[field]}
                    {...(field === 'phone' && { help: C.phoneHelp })}
                    {...(inputMode && { inputMode })}
                    value={draft.contacts[slot][field]}
                    onChange={(value) => {
                      contact(slot, { [field]: value });
                    }}
                    error={
                      problem && (problem === 'required' ? C.required : C.contactInvalid[field])
                    }
                  />
                );
              })}
            </Stack>
          </Fieldset>
        ))}
      </Stack>
    </Stack>
  );
}
