import { ROLE_LABELS } from '@clockwork/shared';

/** Issue panel copy (DESIGN.md §5 S1–S2, §7). Shared strings live in @clockwork/ui-shared. */
export const PANEL_COPY = {
  title: 'Regulatory clocks',
  strip: {
    region: 'Clockwork summary',
    next: (what: string, countdown: string) => `Next: ${what} · ${countdown}`,
    due: (at: string) => `Due ${at}`,
    ifNotifiable: 'if notifiable',
    noneOpen: 'No open obligations',
    allMet: 'All obligations met',
    nothingYet: 'No obligations yet',
    awareness: (at: string) => `Awareness ${at} (incident created)`,
    decisionsNeeded: (count: number) =>
      count === 1 ? '1 decision needed' : `${String(count)} decisions needed`,
    confirmed: (regime: string, outcome: string, by: string, at: string) =>
      `${regime}: ${outcome} · confirmed ${at} by ${by}`,
  },
  access: {
    projectAdmin:
      'You can act as Compliance Owner, Legal Approver and DPO because you administer this project. Role mapping comes with Clockwork settings.',
  },
  actions: {
    recordDecision: 'Record decision',
    addObligation: 'Add obligation',
    explain: 'Explain this clock',
    hideExplanation: 'Hide explanation',
    extend: 'Record extension',
    pause: 'Pause clock',
    resume: 'Resume clock',
    decide: 'Decide',
    changeDecision: 'Change decision',
    recordSubmission: 'Record submission',
  },
  row: {
    startsWhen: (kind: string) => `Starts when the ${kind} is submitted`,
    awaitingAnchor: 'Starts when the decision is recorded',
    notRequired: (outcome: string) => `Not required: ${outcome}`,
    owner: (role: string) => `Owner: ${role}`,
    ownerAccount: (name: string) => `Owner: ${name}`,
    approvers: (roles: string) => `Approvers: ${roles}`,
    relief: (at: string) => `May be met by ${at} (closed-day relief)`,
    paused: (at: string) => `Paused since ${at}`,
    missed: 'Deadline passed before the downgrade',
    missingRegulator: 'Regulator not set in the entity profile',
    manual: 'Added by hand',
    submitted: (at: string, channel: string, reference: string | null, by: string) =>
      `Submitted ${at} · ${channel}${reference === null ? '' : ` · ref ${reference}`} · recorded by ${by}`,
  },
  roles: ROLE_LABELS,
  runway: {
    label: 'Deadline runway',
    skip: 'Skip to the clock list',
    now: 'Now',
    marker: (what: string, at: string) => `${what}, due ${at}. Go to this clock.`,
  },
  degraded: {
    peopleTitle: 'Names are not available to you',
    peopleBody:
      'Jira does not let you browse users, so people show as account ids. Clocks and deadlines are unaffected.',
  },
  live: (what: string, state: string) => `${what}: ${state}`,
  list: {
    showLater: (count: number) =>
      count === 1 ? 'Show 1 waiting or closed' : `Show ${String(count)} waiting or closed`,
    hideLater: 'Hide waiting and closed',
  },
  upcoming: {
    notInForce: (date: string) => `In force from ${date}; starts no clocks yet`,
    notModelled: 'In force; Clockwork does not model its clocks yet',
  },
  setup: {
    title: 'Clockwork is not set up for this site yet',
    descriptionAdmin:
      'Load the Northwind demo to see every clock work on this incident: the entity profile, services, customers and contracts, with this incident linked to them. Your own setup comes with Clockwork settings.',
    descriptionOther:
      'A Jira admin needs to set up the entity profile before Clockwork can start clocks.',
    loadedRefreshFailed:
      'Demo data loaded, but the board could not be read again. It updates within a minute, or reload the issue.',
  },
  empty: {
    title: 'No regimes apply to this entity profile',
    description: 'Check the sector tags and jurisdictions in the entity profile.',
  },
  dialog: {
    you: 'You',
    whenConfirmed: 'When you confirm (Clockwork’s clock, not your device’s)',
    decision: {
      title: 'Record a decision',
      regime: 'Regime',
      outcome: 'Outcome',
      entities: 'Legal entities this decision covers',
      rationale: 'Rationale',
      rationaleHelp: 'Say which facts the decision rests on. It is kept with the record.',
      recordedBy: 'Recorded by',
      recordedAt: 'Recorded at',
      actingAs: (role: string) => `You, as ${role}`,
      confirm: 'Record decision',
    },
    extend: {
      title: 'Record an extension',
      obligation: 'Obligation',
      current: 'Current deadline',
      next: 'New deadline',
      grantedBy: 'Granted by',
      grantedByHelp: 'Who granted it, such as the regulator or the U.S. Attorney General.',
      reason: 'Reason',
      confirm: 'Record extension',
      notLater: 'The new deadline must be later than the current one.',
    },
    pause: {
      title: 'Pause this clock',
      resumeTitle: 'Resume this clock',
      reason: 'Reason',
      confirm: 'Pause clock',
      resumeConfirm: 'Resume clock',
      obligation: 'Obligation',
    },
    submission: {
      title: 'Record a submission',
      obligation: 'Obligation',
      channel: 'How it was sent',
      channels: { portal: 'Regulator portal', email: 'Email', form: 'Form', other: 'Other' },
      sentAt: 'Sent at',
      sentHelp:
        'When it was sent, as on the receipt. Clockwork keeps its own time of recording beside it.',
      reference: 'Regulator reference (optional)',
      starts: 'Starts the clock of',
      future: 'This time is in the future. Enter when it was sent.',
      beforeStart:
        'This time is before the incident became known, or before the report it follows. Check the date and time.',
      confirm: 'Record submission',
    },
    manual: {
      title: 'Add an obligation',
      label: 'What is owed',
      counterpart: 'To whom',
      due: 'Deadline',
      confirm: 'Add obligation',
    },
    date: 'Date',
    dateFormat: 'Format: DD/MM/YYYY',
    time: (zone: string) => `Time (${zone})`,
  },
  demo: {
    load: 'Load demo data (Northwind)',
  },
  tabs: {
    clocks: 'Clocks',
    impact: 'Impact',
  },
  impact: {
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
        'Load the Northwind demo to see what an incident touches: services, customers in six countries, contracts and regulators.',
      catalogueOther:
        'A Jira admin needs to describe your services and customers before Clockwork can show what this incident touches.',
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
  },
  modal: {
    unreadable:
      'Clockwork could not open this dialog. Close it and try again from the panel; nothing was changed.',
  },
  done: {
    decision: 'Decision recorded. The clocks below are updated.',
    extension: 'Extension recorded.',
    pause: 'Clock paused.',
    resume: 'Clock resumed.',
    manual: 'Obligation added.',
    submission: 'Submission recorded. Any clock that depends on it has started.',
    // One per `seed.organizations` outcome of v1.impact.loadDemo.
    demo: {
      linked:
        'Demo data loaded: the profile, services, customers and contracts, with this incident linked.',
      not_permitted:
        'Demo data loaded. Customers were added to Clockwork but not to JSM: you need to be an agent on this service desk to create organisations.',
      no_service_desk:
        'Demo data loaded. This project has no service desk, so the customers were added to Clockwork but not to JSM as organisations.',
    },
    services: 'Affected services recorded.',
    teammate: 'A teammate changed this incident. The board is up to date.',
    dismiss: 'Dismiss',
  },
} as const;
