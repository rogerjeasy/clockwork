import { list, plural } from './plural';
import { SEED_COPY } from './seed';
import { EVIDENCE_COPY, ROLE_LABELS, type MappableRole } from '@clockwork/shared';

/** Copy for the site-wide settings: Setup, Roles and the Entity profile (F1.1, DESIGN.md §7). */
export const SETTINGS_COPY = {
  admin: {
    title: 'Clockwork setup',
    tabs: { setup: 'Setup', roles: 'Roles' },
  },
  setup: {
    ...SEED_COPY,
    intro:
      'What Clockwork can do on this site, and what it still needs. Each item says where to fix it.',
    profile: {
      title: 'Entity profile',
      missing:
        'No entity profile yet, so no regulatory clock runs. Describe your legal entities, or load the Northwind demo below.',
      incomplete: (missing: number) =>
        `${plural(missing, 'regulator', 'regulators')} still to name, so those notices have no addressee.`,
      ready: (entities: number, regimes: readonly string[]) =>
        regimes.length === 0
          ? `${plural(entities, 'legal entity', 'legal entities')}; no regime applies to them yet.`
          : `${plural(entities, 'legal entity', 'legal entities')}; ${list(regimes)} apply.`,
      open: 'Open the entity profile',
    },
    roles: {
      title: 'Roles',
      bootstrap: (roles: readonly string[]) =>
        `Project administrators act as ${list(roles)}. Map these roles to groups or project roles, so the person who drafts a notice and the one who approves it can be two people.`,
      mapped: (mapped: number, total: number) =>
        mapped === total
          ? 'Every role is mapped to Jira groups or project roles.'
          : `${String(mapped)} of ${String(total)} roles mapped to Jira groups or project roles.`,
      open: 'Map roles',
    },
    catalogue: {
      title: 'Services, customers and contracts',
      missing:
        'None described yet, so Clockwork cannot say which customers and contracts an incident touches. Describe them, or load the Northwind demo below.',
      open: 'Open services',
      ready: (services: number, customers: number) =>
        `${plural(services, 'service', 'services')} and ${plural(customers, 'customer', 'customers')} described.`,
    },
    record: {
      title: 'Confluence record',
      notConnected: `${EVIDENCE_COPY.record.notConnected} Until then, incidents have no Regulatory Record in Confluence; their evidence stays complete in Jira.`,
      notCreated:
        'Clockwork creates the restricted Regulatory Records space the first time an incident records evidence. Create it now and become its admin to look inside.',
      ready: (key: string, groups: number) =>
        groups === 0
          ? `Space ${key}. No group holds an evidence role yet, so only Clockwork and the admins who gave themselves access can read it. Map groups to Compliance Owner, Legal Approver, DPO, Executive or Auditor to open it to them.`
          : `Space ${key}, readable by the ${plural(groups, 'group', 'groups')} mapped to the evidence roles.`,
      unmanaged: (key: string) => `Space ${key}. ${EVIDENCE_COPY.record.privateSpace}`,
      projectRoles:
        'Some evidence roles are mapped to project roles only. Confluence cannot grant access to project roles; map groups to give those people the space.',
      grant: 'Give me access',
      granted: 'You are an admin of the Regulatory Records space.',
      open: 'Open the space',
    },
    // F11: the workflow validator is added by a Jira admin; Forge cannot add it for them.
    guard: {
      title: 'Workflow guard',
      intro:
        'Stop an incident from being closed while it still owes a regulator a decision or a notice. Clockwork ships a workflow validator; add it to your incident workflow once.',
      steps: [
        'Open Settings › Work items › Workflows and edit the workflow your incident work type uses.',
        'Select each transition into a Done status, such as Resolved, Closed or Cancelled.',
        'Add a validator and choose “Clockwork – no open regulatory obligations”. Save, then publish the workflow.',
      ],
      behaviour:
        'The transition is refused while the incident owes a statutory deadline now: a decision needed, or a notice running, due soon or overdue. The message names them and points to the Clockwork panel. Reports waiting on an earlier one, soft targets, paused, filed and not-required obligations do not block, nor do drill incidents. If Clockwork cannot read its data, the transition goes through and the error is logged, so an outage never stops a team closing incidents.',
      stepsLabel: 'How to add the workflow guard',
    },
    rules: {
      title: 'Rule library',
      intro:
        'The regimes this version of Clockwork ships. A rule update comes as an app update; each obligation keeps the rule version it started under.',
      columns: {
        regime: 'Regime',
        jurisdiction: 'Jurisdiction',
        version: 'Rule version',
        inForce: 'In force',
      },
      since: (date: string) => `Since ${date}`,
      until: (from: string, to: string) => `${from} to ${to}`,
      open: 'Open the regime library',
    },
    status: { ok: 'Ready', missing: 'Needs attention' },
  },
  roles: {
    intro:
      'Each Clockwork role is held by the Jira groups and project roles you map to it. A project role grants the Clockwork role on the projects where someone holds it; a group grants it everywhere.',
    delay: 'Changes apply within 5 minutes.',
    fourEyes:
      'Nobody may approve a notice they wrote. Map Legal Approver to different people from those who draft, or approvals cannot happen.',
    can: {
      compliance:
        'Decides classification and materiality, drafts and files notices, pauses and extends clocks, and approves where the rule asks. Granted through a group, also edits the entity profile.',
      legal:
        'Decides classification and materiality, drafts notices, pauses and extends clocks, and approves where the rule asks.',
      dpo: 'Decides whether a personal data breach is high risk, and drafts, approves and files data protection notices.',
      account:
        'Drafts and files contractual notices to customers, and tracks contract clauses as obligations.',
      executive:
        'Reads each incident’s evidence record, verifies its chain and exports the evidence pack.',
      auditor:
        'Reads each incident’s evidence record, verifies its chain and exports the evidence pack. Nothing else in Clockwork.',
    } satisfies Record<MappableRole, string>,
    heldBy: 'Held by',
    projectAdmins: 'Project administrators, until you map this role',
    nobody: {
      compliance: 'Nobody yet.',
      legal: 'Nobody yet.',
      dpo: 'Nobody yet.',
      account: 'Nobody yet. Contract notices wait until you map this role.',
      executive: 'Nobody yet. Map this role to give executives the evidence record.',
      auditor: 'Nobody yet. Map this role to give auditors the evidence record.',
    } satisfies Record<MappableRole, string>,
    group: (name: string) => `Group: ${name}`,
    projectRole: (name: string) => `Project role: ${name}`,
    gone: 'No longer in Jira',
    edit: 'Edit',
    editLabel: (role: string) => `Edit who holds ${role}`,
    save: 'Save',
    cancel: 'Cancel',
    picker: {
      label: (role: string) => `Groups and project roles that hold ${role}`,
      placeholder: 'Search groups, or choose a project role',
      groups: 'Groups',
      projectRoles: 'Project roles',
      noOptions: 'No group or project role matches',
      max: (max: number) => `Up to ${String(max)}.`,
    },
    saved: 'Roles saved. They apply within 5 minutes.',
    changed: (who: string, when: string) => `Last changed by ${who}, ${when}`,
    someone: 'someone',
  },
  profile: {
    title: 'Entity profile',
    intro:
      'The legal entities Clockwork reports for. Their sector and jurisdictions decide which regimes apply; their regulators receive the notices.',
    readOnly: 'Jira admins, and Compliance Owners granted through a group, can change it.',
    empty: {
      title: 'No entity profile yet',
      description:
        'Describe the legal entities your company reports for. Until you do, no regulatory clock runs.',
    },
    noEntitiesReadOnly:
      'No entity profile yet. Ask a Jira admin or your Compliance Owner to describe your legal entities.',
    add: 'Add legal entity',
    edit: 'Edit',
    editLabel: (name: string) => `Edit ${name}`,
    rename: 'Rename profile',
    history: 'Change history',
    hideHistory: 'Hide change history',
    groupName: 'Profile name',
    groupHelp: 'Usually your group’s name, such as “Northwind group”.',
    saved: 'Entity profile saved. Open incidents use it from now on.',
    changed: (who: string, when: string) => `Last changed by ${who}, ${when}`,
    neverChanged: 'Set up before Clockwork kept a change history.',
    someone: 'someone',
    card: {
      country: 'Country',
      zone: 'Time zone',
      calendar: 'Business days',
      sector: 'Sector',
      jurisdictions: 'Jurisdictions',
      parent: 'Part of',
      turnover: 'Annual turnover',
      lei: 'LEI',
      currency: 'Reporting currency',
      contact: { primary: 'Primary contact', secondary: 'Second contact' },
      contactLine: (name: string, email: string, phone: string) => `${name}, ${email}, ${phone}`,
      applies: 'Regimes that apply',
      upcoming: (regime: string, date: string) => `${regime} from ${date}`,
      noRegime: 'No regime applies to this entity.',
      regulators: 'Reports to',
      missingRegulator: (regime: string) => `${regime}: regulator not named yet`,
      regulator: (regime: string, name: string, short: string) => `${regime}: ${name} (${short})`,
      none: '—',
    },
    form: {
      titleAdd: 'Add a legal entity',
      titleEdit: (name: string) => `Edit ${name}`,
      name: 'Legal name',
      country: 'Country of incorporation',
      zone: 'Time zone of record',
      calendar: 'Business-day calendar',
      calendarHelp: 'Used for deadlines that count business days.',
      sector: 'Sector',
      sectorHelp: 'What the entity is under each law. This decides which regimes apply.',
      jurisdictions: 'Jurisdictions it operates in',
      parent: 'Part of',
      parentNone: 'None: it is the group’s top entity',
      parentHelp: 'A listed parent reports a subsidiary’s incident too, as SEC Item 1.05 requires.',
      turnover: 'Last financial year’s turnover (EUR)',
      turnoverHelp: 'Optional. NIS2 compares an incident’s losses with it.',
      lei: 'Legal Entity Identifier (LEI)',
      leiHelp:
        'Optional. The 20-character code GLEIF lists for the entity. DORA notices ask for it.',
      leiInvalid:
        'Enter the 20-character LEI exactly as GLEIF lists it: its check digits do not match.',
      currency: 'Reporting currency',
      currencyHelp: 'Optional. The ISO 4217 code its notices report amounts in, such as EUR.',
      currencyInvalid: 'Enter a three-letter ISO 4217 code, such as EUR or USD.',
      contactsHelp:
        'Who regulators call about this entity’s notices. Notices start from them; only people who can edit the profile see them.',
      contact: { primary: 'Primary contact', secondary: 'Second contact (a person or a team)' },
      contactField: { name: 'Contact name', email: 'Email', phone: 'Telephone' },
      contactInvalid: {
        name: 'Required',
        email: 'Enter an email address, such as name@example.com.',
        phone: 'Enter the number with its international prefix, such as +44 20 7946 0000.',
      },
      phoneHelp: 'With the international prefix, such as +44 20 7946 0000.',
      regulators: 'Regulators',
      regulatorsHelp:
        'Who receives each regime’s notices. Review the change to see which regimes apply.',
      regulatorFor: (regime: string) => `${regime} reports to`,
      regulatorName: 'Name',
      regulatorShort: 'Short name',
      regulatorZone: 'Time zone',
      addRegulator: 'Add a regulator',
      removeRegulator: (regime: string) => `Remove the ${regime} regulator`,
      required: 'Required',
      turnoverInvalid: 'Enter an amount above zero, or leave it empty.',
      regulatorIncomplete: 'Give the regulator a name, a short name and a time zone.',
      shortTooLong: 'At most 16 characters',
      review: 'Review changes',
      cancel: 'Cancel',
      remove: 'Remove entity',
      parentOfOthers: (names: string) =>
        `${names} name this entity as their group parent. Change them first.`,
      noMatch: 'Nothing matches',
    },
    review: {
      title: 'Review the change',
      changes: 'What changes',
      noChanges: 'Nothing changed.',
      named: (name: string) => `Profile renamed to ${name}`,
      added: (name: string) => `${name} added`,
      removed: (name: string) => `${name} removed`,
      changedFields: (name: string, fields: string) => `${name}: ${fields}`,
      closures: 'Closures changed',
      effects: 'Effect on open incidents',
      noEffects: 'No open incident’s obligations change.',
      firstProfile: 'No incident has clocks yet, so nothing else changes.',
      effect: {
        added: 'Starts',
        removed: 'No longer owed',
        removedRecorded: 'No longer owed; it has a decision, draft or submission',
        moved: (from: string, to: string) => `Due moves from ${from} to ${to}`,
      },
      truncated:
        'Clockwork could not look at every incident, or lists only the first 200 effects. Incidents you cannot open in Jira are not shown.',
      missing: (regimes: string) => `Still to name: the regulator for ${regimes}.`,
      reason: 'Why is this change right?',
      reasonHelp:
        'It removes obligations that already have a decision, draft or submission. The reason is kept with the change; their evidence stays on each incident.',
      save: 'Save changes',
      back: 'Back to editing',
      columns: { incident: 'Incident', obligation: 'Obligation', effect: 'Effect' },
    },
    fields: {
      name: 'name',
      country: 'country',
      zone: 'time zone',
      calendar: 'business days',
      sectorTags: 'sector',
      jurisdictions: 'jurisdictions',
      regulators: 'regulators',
      parentId: 'group parent',
      annualTurnoverEur: 'turnover',
      lei: 'LEI',
      reportingCurrency: 'reporting currency',
      contacts: 'regulator contacts',
    },
    historyList: {
      title: 'Change history',
      empty: 'No change has been saved yet.',
      version: (version: number) => `Version ${String(version)}`,
      legacy: 'Version 0, set up before Clockwork kept a change history',
      by: (who: string, when: string) => `${who}, ${when}`,
      reason: (reason: string) => `Reason: ${reason}`,
    },
  },
  /** How a chosen value leaves a multi-select, whose remove crosses are left out. */
  chooseAgain: 'Choose a chosen item again, or press Backspace, to remove it.',
  roleLabels: ROLE_LABELS,
} as const;
