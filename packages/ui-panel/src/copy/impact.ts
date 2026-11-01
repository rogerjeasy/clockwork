/** Impact tab copy (DESIGN.md S4). Part of PANEL_COPY, the panel's one catalogue. */
export const IMPACT_COPY = {
  region: 'Impact',
  sources: 'Sources: Jira and the Clockwork catalogue',
  refresh: 'Refresh',
  edit: 'Edit affected services',
  summary: 'Summary',
  services: (total: number, critical: number) => {
    const noun = total === 1 ? 'affected service' : 'affected services';
    if (critical === 0) return `${String(total)} ${noun}`;
    if (critical === total)
      return `${String(total)} ${noun}, ${total === 1 ? 'critical' : 'all critical'}`;
    return `${String(total)} ${noun}, ${String(critical)} critical`;
  },
  customers: (total: number, countries: number, eu: number) => {
    const orgs =
      total === 1 ? '1 customer organisation' : `${String(total)} customer organisations`;
    if (countries === 0) return `${orgs}, countries unknown`;
    const where = countries === 1 ? 'in 1 country' : `in ${String(countries)} countries`;
    if (eu === 0) return `${orgs} ${where}`;
    const members =
      eu === 1 ? '1 of them an EU member state' : `${String(eu)} of them EU member states`;
    return `${orgs} ${where}, ${members}`;
  },
  noCustomers: 'No customer organisations reached',
  data: (labels: string) => `Data in scope: ${labels}`,
  noData: 'No data categories recorded for these services',
  contracts: (total: number, at: string) =>
    total === 1
      ? `1 contract may require a customer notice; if triggered, it is due ${at}`
      : `${String(total)} contracts may require a customer notice; if triggered, the first is due ${at}`,
  regulators: (list: string) => `Regulators in scope: ${list}`,
  upcoming: (list: string) => `Upcoming: ${list}`,
  upcomingItem: (regime: string, from: string) => `${regime} from ${from}`,
  source: {
    label: (source: string) => `Source: ${source}`,
    recorded: (name: string, at: string) => `recorded by ${name}, ${at}`,
    notRecorded: 'not recorded yet',
    catalogue: 'Clockwork catalogue',
    organizations: 'Organizations field',
    profile: 'entity profile',
  },
  degraded: {
    organizationsTitle: 'The Organizations field is unavailable',
  },
  gaps: {
    title: 'Part of the picture is missing',
    no_services_recorded:
      'No affected services are recorded yet, so every legal entity is treated as affected.',
    unknown_service: (name: string) =>
      `${name} was recorded as affected but is no longer in Clockwork’s catalogue.`,
    unknown_entity: (service: string, entity: string) =>
      `${service} names a legal entity (${entity}) that the entity profile does not have.`,
    customer_country_unknown: (names: string) =>
      `No country is recorded for ${names}, so the regimes that depend on where customers are cannot use it.`,
    organization_not_in_catalogue: (names: string, count: number) =>
      count === 1
        ? `${names} is named on the incident but not in Clockwork’s catalogue: its country and contracts are unknown.`
        : `${names} are named on the incident but not in Clockwork’s catalogue: their country and contracts are unknown.`,
    organizations_unreadable:
      'Clockwork could not read the incident’s Organizations field. Customers named there are missing; customers reached through services are shown.',
    regulator_missing: (entity: string, regime: string) =>
      `${entity} has no ${regime} regulator in the entity profile.`,
    askAdmin: 'A Jira admin can add the missing details to Clockwork’s catalogue.',
  },
  map: {
    label: 'Impact map',
    services: 'Affected services',
    named: 'Named on the incident',
    entities: 'Legal entities and regulators',
    provides: (services: string) => `Provides ${services}`,
    parentOf: (entities: string) => `Parent of ${entities}`,
    allEntities: 'Every entity, until services are recorded',
    customersOf: (count: number, service: string) =>
      `${count === 1 ? '1 customer' : `${String(count)} customers`} of ${service}`,
    customers: (count: number) => (count === 1 ? '1 customer' : `${String(count)} customers`),
    notice: (hours: number) => `${String(hours)} h notice`,
    countryUnknown: 'country unknown',
    noCustomers: 'No customers recorded for this service',
  },
  details: {
    label: 'Impact details',
    services: 'Services',
    customers: 'Customers',
    data: 'Data',
    contracts: 'Contracts',
    providedBy: (entities: string) => `Provided by ${entities}`,
    usedBy: (count: number) =>
      count === 1 ? 'Used by 1 customer' : `Used by ${String(count)} customers`,
    via: (services: string) => `Uses ${services}`,
    named: 'Named on the incident',
    heldBy: (services: string) => `Held by ${services}`,
    noContracts: 'No contract with a notification clause applies to these customers.',
    none: 'Nothing recorded.',
  },
  contract: {
    trigger: 'Applies if',
    channel: 'How to notify',
    due: (at: string) => `If triggered, due ${at}`,
    track: 'Track as obligation',
    tracked: 'Tracked on the Clocks tab',
    noticeLabel: (reference: string) => `Customer notice · ${reference}`,
  },
  empty: {
    catalogueTitle: 'Clockwork does not know your services and customers yet',
    catalogueAdmin:
      'Describe them on Apps › Clockwork › Services and customers, or load the Northwind demo to see what an incident touches: services, customers in six countries, contracts and regulators.',
    catalogueOther:
      'Your services and customers need describing on Apps › Clockwork › Services and customers before Clockwork can show what this incident touches. A Jira admin, Compliance Owner or Account Owner can do it.',
  },
  dialog: {
    title: 'Affected services',
    filter: 'Filter services',
    none: 'No services match.',
    reason: 'Why is a service no longer affected?',
    reasonHelp: 'Kept with the record, so a reviewer later sees why the picture changed.',
    affected: 'Affected services',
    removed: 'No longer affected',
    nothing: 'None',
    confirm: 'Save affected services',
  },
} as const;
