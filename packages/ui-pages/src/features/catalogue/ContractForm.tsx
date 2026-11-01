import type { CatalogueView } from '@clockwork/shared';
import type { CatalogueContract, ImpactCatalogue } from '@clockwork/shared/impact';
import { useState } from 'react';
import { CATALOGUE_COPY } from '../../copy';
import { Choice, TextInput } from '../fields';
import { useCatalogueChange, ItemForm } from './ItemForm';
import { contractDraft, contractFrom, contractName, contractProblems } from './model';

const C = CATALOGUE_COPY.form;

/** One contract's notice clause (F1.2): whose, where, within how long, and what triggers it. */
export function ContractForm(props: {
  readonly view: CatalogueView;
  readonly catalogue: ImpactCatalogue;
  readonly contract: CatalogueContract | null;
  readonly onDone: (view: CatalogueView, notice: string) => void;
  readonly onCancel: () => void;
  readonly onReload: () => void;
}) {
  const { catalogue, contract } = props;
  const change = useCatalogueChange(props.view);
  const [draft, setDraft] = useState(() => contractDraft(contract));
  const [tried, setTried] = useState(false);
  const problems = contractProblems(draft);
  const show = (field: keyof typeof problems) =>
    tried && problems[field] !== undefined
      ? problems[field] === 'invalid'
        ? C.hoursInvalid
        : C.required
      : undefined;
  const done = (notice: string) => (view: CatalogueView | null) => {
    if (view) props.onDone(view, notice);
  };
  const text = (
    id: keyof typeof draft & ('reference' | 'trigger' | 'channel' | 'notice'),
    label: string,
    help: string,
  ) => (
    <TextInput
      id={`contract-${id}`}
      label={label}
      help={help}
      value={draft[id]}
      {...(id === 'notice' && { inputMode: 'decimal' as const })}
      onChange={(value) => {
        setDraft({ ...draft, [id]: value });
      }}
      error={show(id)}
    />
  );
  return (
    <ItemForm
      title={contract ? C.titleEdit(contractName(catalogue, contract)) : C.titleAdd.contract}
      pending={change.pending}
      error={change.error?.message ?? null}
      onCancel={props.onCancel}
      onReload={props.onReload}
      onSave={() => {
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        void change
          .run({ kind: 'contract.upsert', contract: contractFrom(draft, catalogue) })
          .then(done(CATALOGUE_COPY.saved));
      }}
      {...(contract && {
        remove: {
          label: C.remove.contract,
          confirm: C.confirmRemove.contract,
          blocked: null,
          onConfirm: () => {
            void change
              .run({ kind: 'contract.remove', id: contract.id })
              .then(done(CATALOGUE_COPY.removed));
          },
        },
      })}
    >
      <Choice
        id="contract-customer"
        label={C.customer}
        {...(contract && { help: C.customerFixed, isDisabled: true })}
        noMatch={C.noMatch}
        options={catalogue.customers.map((c) => ({ value: c.id, label: c.name }))}
        value={draft.customerId}
        onChange={(customerId) => {
          setDraft({ ...draft, customerId });
        }}
        error={show('customerId')}
      />
      {text('reference', C.reference, C.referenceHelp)}
      {text('notice', C.notice, C.noticeHelp)}
      {text('trigger', C.trigger, C.triggerHelp)}
      {text('channel', C.channel, C.channelHelp)}
    </ItemForm>
  );
}
