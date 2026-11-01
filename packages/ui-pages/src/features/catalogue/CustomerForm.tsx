import type { CatalogueView } from '@clockwork/shared';
import type { CatalogueCustomer, ImpactCatalogue } from '@clockwork/shared/impact';
import { COUNTRY_CODES } from '@clockwork/shared/rules';
import { usePlatformContext, useQuery } from '@clockwork/ui-shared';
import { useMemo, useState } from 'react';
import { CATALOGUE_COPY } from '../../copy';
import { Choice, TextInput } from '../fields';
import { useCatalogueChange, ItemForm } from './ItemForm';
import { customerDraft, customerFrom, customerProblems, servicesListing } from './model';

const C = CATALOGUE_COPY.form;

/** One customer (F1.2): its country, and the JSM organisation it is (C7). */
export function CustomerForm(props: {
  readonly view: CatalogueView;
  readonly catalogue: ImpactCatalogue;
  readonly customer: CatalogueCustomer | null;
  readonly onDone: (view: CatalogueView, notice: string) => void;
  readonly onCancel: () => void;
  readonly onReload: () => void;
}) {
  const { catalogue, customer } = props;
  const { locale } = usePlatformContext();
  const change = useCatalogueChange(props.view);
  const organizations = useQuery('v1.catalogue.organizations', {});
  const [draft, setDraft] = useState(() => customerDraft(customer));
  const [tried, setTried] = useState(false);
  const problems = customerProblems(draft);
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    return [
      { value: '', label: CATALOGUE_COPY.noCountry },
      ...COUNTRY_CODES.map((code) => ({ value: code, label: names.of(code) ?? code })).toSorted(
        (a, b) => a.label.localeCompare(b.label, locale),
      ),
    ];
  }, [locale]);
  // An organisation another customer is already linked to is not offered (C7).
  const linked = new Set(
    catalogue.customers.flatMap((c) =>
      c.id !== customer?.id && c.orgId !== null ? [c.orgId] : [],
    ),
  );
  const listed =
    organizations.status === 'success'
      ? organizations.data.organizations
          .filter((org) => !linked.has(org.id))
          .map((org) => ({ value: org.id, label: org.name }))
      : [];
  // The linked organisation stays shown while the list loads, or if Jira leaves it out.
  const current = customer?.orgId ?? null;
  const orgOptions = [
    { value: '', label: CATALOGUE_COPY.notLinked },
    ...(current !== null && !listed.some((o) => o.value === current)
      ? [{ value: current, label: `#${current}` }]
      : []),
    ...listed,
  ];
  const contracts = customer
    ? catalogue.contracts.filter((c) => c.customerId === customer.id).length
    : 0;
  const done = (notice: string) => (view: CatalogueView | null) => {
    if (view) props.onDone(view, notice);
  };
  return (
    <ItemForm
      title={customer ? C.titleEdit(customer.name) : C.titleAdd.customer}
      pending={change.pending}
      error={change.error?.message ?? null}
      onCancel={props.onCancel}
      onReload={props.onReload}
      onSave={() => {
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        void change
          .run({ kind: 'customer.upsert', customer: customerFrom(draft, catalogue) })
          .then(done(CATALOGUE_COPY.saved));
      }}
      {...(customer && {
        remove: {
          label: C.remove.customer,
          confirm: C.confirmRemove.customer(servicesListing(catalogue, customer.id)),
          blocked: contracts > 0 ? C.customerHasContracts(contracts) : null,
          onConfirm: () => {
            void change
              .run({ kind: 'customer.remove', id: customer.id })
              .then(done(CATALOGUE_COPY.removed));
          },
        },
      })}
    >
      <TextInput
        id="customer-name"
        label={C.name}
        value={draft.name}
        onChange={(name) => {
          setDraft({ ...draft, name });
        }}
        error={tried && problems.name !== undefined && C.required}
      />
      <Choice
        id="customer-country"
        label={C.country}
        help={C.countryHelp}
        noMatch={C.noMatch}
        options={countries}
        value={draft.country}
        onChange={(country) => {
          setDraft({ ...draft, country });
        }}
      />
      <Choice
        id="customer-organization"
        label={C.organization}
        help={organizations.status === 'error' ? C.organizationsUnavailable : C.organizationHelp}
        noMatch={C.noMatch}
        options={orgOptions}
        value={draft.orgId}
        onChange={(orgId) => {
          setDraft({ ...draft, orgId });
        }}
      />
    </ItemForm>
  );
}
