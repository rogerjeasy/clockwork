import { plural } from './plural';

/** Copy for the services, customers and contracts editor (F1.2, DESIGN.md §7). */
export const CATALOGUE_COPY = {
  title: 'Services and customers',
  intro:
    'What Clockwork needs to know beyond Jira: which services an incident can touch, whom they serve, and which contracts promise a notice. The Impact tab of every incident reads it.',
  readOnly:
    'Jira admins, and Compliance Owners and Account Owners granted through a group, can change it.',
  empty: {
    title: 'No services or customers yet',
    description:
      'Describe your services, the customers they serve and the contracts that promise a notice. Until then the Impact tab cannot say whom an incident touches.',
  },
  tabs: {
    label: 'Catalogue sections',
    services: (count: number) => `Services (${String(count)})`,
    customers: (count: number) => `Customers (${String(count)})`,
    contracts: (count: number) => `Contracts (${String(count)})`,
  },
  add: { service: 'Add service', customer: 'Add customer', contract: 'Add contract' },
  edit: 'Edit',
  editLabel: (name: string) => `Edit ${name}`,
  saved: 'Saved. The Impact tab uses it from now on.',
  removed: 'Removed.',
  changed: (who: string, when: string) => `Last changed by ${who}, ${when}`,
  neverChanged: 'Set up before Clockwork kept a change history.',
  someone: 'someone',
  none: '—',
  columns: {
    service: 'Service',
    criticality: 'Criticality',
    data: 'Data held',
    providedBy: 'Provided by',
    customers: 'Customers',
    customer: 'Customer',
    country: 'Country',
    organization: 'JSM organisation',
    contract: 'Clause',
    notice: 'Notice within',
    trigger: 'Triggered by',
  },
  customersCount: (count: number) => plural(count, 'customer', 'customers'),
  hours: (hours: number) => plural(hours, 'hour', 'hours'),
  noCountry: 'Not recorded',
  notLinked: 'Not linked',
  empties: {
    services: 'No services yet.',
    customers: 'No customers yet.',
    contracts: 'No contracts yet. Add customers first, then their notice clauses.',
  },
  form: {
    titleAdd: { service: 'Add a service', customer: 'Add a customer', contract: 'Add a contract' },
    titleEdit: (name: string) => `Edit ${name}`,
    name: 'Name',
    description: 'Description',
    descriptionHelp: 'Optional. What the service does, as your responders call it.',
    criticality: 'Criticality',
    criticalityHelp: 'Critical if it supports a critical or important function (DORA Art. 3(22)).',
    data: 'Data it holds',
    providedBy: 'Provided by',
    providedByHelp: 'The legal entities that provide it. They are the ones that may owe a notice.',
    customers: 'Customers who use it',
    country: 'Country',
    countryHelp: 'Where the customer is. Regimes count the member states an incident reaches.',
    organization: 'JSM organisation',
    organizationHelp:
      'Links the customer to the organisation named on incidents, so the Impact tab finds it.',
    organizationsUnavailable: 'Jira did not list your organisations. You can link it later.',
    customer: 'Customer',
    customerFixed:
      'A saved clause stays with its customer, because notices tracked from it are addressed to them.',
    reference: 'Clause',
    referenceHelp: 'Where the clause is, such as “MSA §12.3”.',
    notice: 'Notice within (hours)',
    noticeHelp: 'Hours from awareness, as the clause states them.',
    trigger: 'What triggers it',
    triggerHelp: 'In the contract’s own words.',
    channel: 'How to notify',
    channelHelp: 'The address or portal the clause names.',
    required: 'Required',
    hoursInvalid: 'Enter a whole number of hours, from 1.',
    save: 'Save',
    cancel: 'Cancel',
    noMatch: 'Nothing matches',
    remove: { service: 'Remove service', customer: 'Remove customer', contract: 'Remove contract' },
    confirmRemove: {
      service:
        'Remove this service? Incidents that recorded it keep their evidence and will say it is no longer in the catalogue.',
      customer: (services: number) =>
        services === 0
          ? 'Remove this customer?'
          : `Remove this customer? It also leaves the ${plural(services, 'service', 'services')} that list it.`,
      contract: 'Remove this clause? Notices already tracked from it stay on their incidents.',
    },
    customerHasContracts: (count: number) =>
      `It has ${plural(count, 'contract', 'contracts')}. Remove ${count === 1 ? 'it' : 'them'} first.`,
    confirm: 'Remove',
    keep: 'Keep it',
    reload: 'Reload and close the form',
  },
  history: 'Change history',
  hideHistory: 'Hide change history',
  historyList: {
    empty: 'No change has been saved yet.',
    version: (version: number) => `Version ${String(version)}`,
    legacy: 'Version 0, set up before Clockwork kept a change history',
    by: (who: string, when: string) => `${who}, ${when}`,
    change: {
      added: (item: string, name: string) => `${item} added: ${name}`,
      changed: (item: string, name: string) => `${item} changed: ${name}`,
      removed: (item: string, name: string) => `${item} removed: ${name}`,
    },
    items: { service: 'Service', customer: 'Customer', contract: 'Contract' },
    more: (count: number) => `and ${plural(count, 'more change', 'more changes')}`,
  },
} as const;
