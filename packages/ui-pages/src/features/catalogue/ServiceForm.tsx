import { Checkbox } from '@atlaskit/checkbox';
import { Fieldset, HelperMessage, Label } from '@atlaskit/form';
import { Inline, Stack } from '@atlaskit/primitives/compiled';
import Select from '@atlaskit/select';
import type { CatalogueView } from '@clockwork/shared';
import {
  CRITICALITY_LABELS,
  DATA_CATEGORIES,
  DATA_CATEGORY_LABELS,
  type CatalogueService,
  type Criticality,
  type ImpactCatalogue,
} from '@clockwork/shared/impact';
import { useState } from 'react';
import { CATALOGUE_COPY, SETTINGS_COPY } from '../../copy';
import { Choice, TextInput, type Option } from '../fields';
import { MULTI_SELECT } from '../multiSelect';
import { useCatalogueChange, ItemForm } from './ItemForm';
import { serviceDraft, serviceFrom, serviceProblems } from './model';

const C = CATALOGUE_COPY.form;

/** One service (F1.2): what it is, what data it holds, who provides it and who uses it. */
export function ServiceForm(props: {
  readonly view: CatalogueView;
  readonly catalogue: ImpactCatalogue;
  readonly service: CatalogueService | null;
  readonly onDone: (view: CatalogueView, notice: string) => void;
  readonly onCancel: () => void;
  readonly onReload: () => void;
}) {
  const { catalogue, service } = props;
  const change = useCatalogueChange(props.view);
  const [draft, setDraft] = useState(() => serviceDraft(service));
  const [tried, setTried] = useState(false);
  const problems = serviceProblems(draft);
  const customers = catalogue.customers.map((c) => ({ value: c.id, label: c.name }));
  const criticalities = (Object.keys(CRITICALITY_LABELS) as Criticality[]).map((value) => ({
    value,
    label: CRITICALITY_LABELS[value],
  }));
  const done = (notice: string) => (view: CatalogueView | null) => {
    if (view) props.onDone(view, notice);
  };
  return (
    <ItemForm
      title={service ? C.titleEdit(service.name) : C.titleAdd.service}
      pending={change.pending}
      error={change.error?.message ?? null}
      onCancel={props.onCancel}
      onReload={props.onReload}
      onSave={() => {
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        void change
          .run({ kind: 'service.upsert', service: serviceFrom(draft, catalogue) })
          .then(done(CATALOGUE_COPY.saved));
      }}
      {...(service && {
        remove: {
          label: C.remove.service,
          confirm: C.confirmRemove.service,
          blocked: null,
          onConfirm: () => {
            void change
              .run({ kind: 'service.remove', id: service.id })
              .then(done(CATALOGUE_COPY.removed));
          },
        },
      })}
    >
      <TextInput
        id="service-name"
        label={C.name}
        value={draft.name}
        onChange={(name) => {
          setDraft({ ...draft, name });
        }}
        error={tried && problems.name !== undefined && C.required}
      />
      <Choice
        id="service-criticality"
        label={C.criticality}
        help={C.criticalityHelp}
        noMatch={C.noMatch}
        options={criticalities}
        value={draft.criticality}
        onChange={(value) => {
          setDraft({ ...draft, criticality: value as Criticality });
        }}
        error={tried && problems.criticality !== undefined && C.required}
      />
      <Fieldset legend={C.data}>
        <Inline space="space.200" shouldWrap>
          {DATA_CATEGORIES.map((category) => (
            <Checkbox
              key={category}
              label={DATA_CATEGORY_LABELS[category].label}
              isChecked={draft.dataCategories.includes(category)}
              onChange={(event) => {
                const on = event.currentTarget.checked;
                setDraft({
                  ...draft,
                  dataCategories: on
                    ? [...draft.dataCategories, category]
                    : draft.dataCategories.filter((c) => c !== category),
                });
              }}
            />
          ))}
        </Inline>
      </Fieldset>
      {props.view.entities.length > 0 && (
        <Fieldset legend={C.providedBy}>
          <Stack space="space.050">
            <Inline space="space.200" shouldWrap>
              {props.view.entities.map((entity) => (
                <Checkbox
                  key={entity.id}
                  label={entity.name}
                  isChecked={draft.entityIds.includes(entity.id)}
                  onChange={(event) => {
                    const on = event.currentTarget.checked;
                    setDraft({
                      ...draft,
                      entityIds: on
                        ? [...draft.entityIds, entity.id]
                        : draft.entityIds.filter((id) => id !== entity.id),
                    });
                  }}
                />
              ))}
            </Inline>
            <HelperMessage>{C.providedByHelp}</HelperMessage>
          </Stack>
        </Fieldset>
      )}
      {customers.length > 0 && (
        <Stack space="space.050">
          <Label htmlFor="service-customers">{C.customers}</Label>
          <Select<Option, true>
            inputId="service-customers"
            {...MULTI_SELECT}
            options={customers}
            value={customers.filter((c) => draft.customerIds.includes(c.value))}
            noOptionsMessage={() => C.noMatch}
            onChange={(next) => {
              setDraft({ ...draft, customerIds: next.map((option) => option.value) });
            }}
          />
          <HelperMessage>{SETTINGS_COPY.chooseAgain}</HelperMessage>
        </Stack>
      )}
      <TextInput
        id="service-description"
        label={C.description}
        help={C.descriptionHelp}
        value={draft.description}
        onChange={(description) => {
          setDraft({ ...draft, description });
        }}
      />
    </ItemForm>
  );
}
