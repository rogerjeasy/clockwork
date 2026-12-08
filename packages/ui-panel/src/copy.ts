import { EVIDENCE_COPY, ROLE_LABELS } from '@clockwork/shared';
// The Classify and Impact tabs load lazily, so their copy stays out of the
// initial bundle: named exports here, not keys of PANEL_COPY.
export { AWARENESS_COPY, gapText } from './copy/awareness';
export { CLASSIFY_COPY } from './copy/classify';
export { DRAFTS_COPY } from './copy/drafts';
export { EVIDENCE_TAB_COPY } from './copy/evidence';
export { IMPACT_COPY } from './copy/impact';

/** Issue panel copy (DESIGN.md §5 S1–S2, §7). Shared strings live in @clockwork/ui-shared. */
export const PANEL_COPY = {
  title: 'Regulatory clocks',
  strip: {
    region: 'Clockwork summary',
    next: (what: string, countdown: string) => `Next: ${what} · ${countdown}`,
    /** The next deadline is an undecided obligation's backstop: the decision comes first. */
    nextDecide: (what: string, when: string) => `Next: decide ${what} — ${when}`,
    overdueIfNotifiable: 'overdue if notifiable',
    due: (at: string) => `Due ${at}`,
    noneOpen: 'No open obligations',
    allMet: 'All obligations met',
    nothingYet: 'No obligations yet',
    awareness: (at: string) => `Awareness ${at} (incident created)`,
    decisionsNeeded: (count: number) =>
      count === 1 ? '1 decision needed' : `${String(count)} decisions needed`,
    // Before any decision the board leads with the one thing to do (gap P1-1).
    decideFirst: (count: number) =>
      count === 1
        ? 'Is this notifiable? 1 decision starts the clocks'
        : `Is this notifiable? ${String(count)} decisions start the clocks`,
    backstop: (what: string, countdown: string) => `Backstop if notifiable: ${what} · ${countdown}`,
    confirmed: (regime: string, outcome: string, by: string, at: string) =>
      `${regime}: ${outcome} · confirmed ${at} by ${by}`,
  },
  access: {
    projectAdmin:
      'You act as Compliance, Legal and DPO (project admin). A Jira admin maps roles on Apps › Clockwork › Setup.',
  },
  actions: {
    recordDecision: 'Record decision',
    decideNow: 'Classify now',
    addObligation: 'Add obligation',
    explain: 'Explain this clock',
    hideExplanation: 'Hide explanation',
    extend: 'Record extension',
    pause: 'Pause clock',
    resume: 'Resume clock',
    writtenStatement: 'Record written statement',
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
    needsApproval: (roles: string) => `Needs approval: ${roles}`,
    approved: (who: string, n: number) => `Approved by ${who} · version ${String(n)}`,
    approvedBy: (name: string, role: string) => `${name} (${role})`,
    filedUnapproved: (roles: string, reason: string) =>
      `Filed without the approval of ${roles}: ${reason}`,
    relief: (at: string) => `May be met by ${at} (closed-day relief)`,
    paused: (at: string) => `Paused since ${at}`,
    pausedUntil: (at: string, ends: string) => `Paused since ${at}; runs again ${ends}`,
    missed: 'Deadline passed before the downgrade',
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
  timeline: {
    label: 'Timeline',
    marker: {
      awareness: 'Awareness',
      decision: 'First decision',
      now: 'Now',
      sign: 'Earliest sign',
    },
    markerAt: (what: string, at: string) => `${what} · ${at}`,
    end: (at: string) => `Range ends ${at}`,
    bar: (p: {
      title: string;
      entity: string;
      due: string;
      state: string;
      ifNotifiable: boolean;
      later: boolean;
    }) =>
      `${p.title}, ${p.entity}, due ${p.due}${p.ifNotifiable ? ' if notifiable' : ''}, ${p.state}${p.later ? ', later than shown' : ''}`,
    later: 'later',
    noDeadline: 'No deadline running yet',
    ghostToggle: 'Show if awareness was at the earliest sign',
    ghostDue: (at: string) => `If aware at the earliest sign: due ${at}`,
  },
  // F11 soft guard: the incident moved to a Done status with obligations still owed.
  closedWithOpen: {
    title: 'This incident is closed in Jira, but its obligations are not',
    body: (open: number) =>
      `${open === 1 ? '1 obligation is' : `${String(open)} obligations are`} still open. Closing the issue stops no clock.`,
  },
  degraded: {
    peopleTitle: 'Names are not available to you',
    peopleBody: 'You cannot browse users, so people show as account ids. Clocks are unaffected.',
  },
  live: (what: string, state: string, ifNotifiable: boolean) =>
    `${what}: ${state}${ifNotifiable ? ' if notifiable' : ''}`,
  entity: {
    summary: (open: number, next: string | null) =>
      `${open === 1 ? '1 open' : `${String(open)} open`}${next === null ? '' : ` · next ${next}`}`,
    unassigned: 'Not tied to an entity',
  },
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
      'Load the Northwind demo to see every clock on this incident. Set up your own entities on Apps › Clockwork › Setup.',
    descriptionOther:
      'A Jira admin sets Clockwork up on Apps › Clockwork › Setup before clocks can start.',
    openSetup: 'Open Setup',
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
      eventTime: 'Clocks run from',
      eventFuture: 'This time is in the future. Enter when it happened.',
      eventBeforeLogged:
        'This is before the incident was logged in Jira. If that is when it happened, keep it: the clocks run from this time, so the deadline is earlier.',
      eventLater: (at: string) =>
        `The clocks already run from ${at}, the earliest time stated. A later time is recorded but does not move them; only an earlier one does.`,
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
      // A law-enforcement delay (45 CFR 164.412, ADR-41).
      writtenTitle: 'Record a written statement',
      writtenConfirm: 'Record statement',
      statement: EVIDENCE_COPY.detail.statement,
      oral: 'Oral statement',
      written: 'Written statement',
      oralHelp: (days: number) =>
        `An oral statement delays the notices for at most ${String(days)} days, unless a written statement follows within them (164.412(b)). Name the official and the agency in the reason.`,
      until: 'The period the written statement gives ends',
      untilPast: 'The period must end in the future.',
      together: (n: number) =>
        `Pause the other ${String(n)} running ${n === 1 ? 'notice' : 'notices'} of this breach too`,
      togetherHelp: 'A law-enforcement delay applies to every notice of the breach (164.412).',
      resumeTogether: (n: number) =>
        `Resume the other ${String(n)} paused ${n === 1 ? 'notice' : 'notices'} of this breach too`,
      also: 'Also',
    },
    submission: {
      title: 'Record a submission',
      obligation: 'Obligation',
      channel: 'How it was sent',
      channels: EVIDENCE_COPY.channel,
      sentAt: 'Sent at',
      sentHelp:
        'When it was sent, as on the receipt. Clockwork keeps its own time of recording beside it.',
      filed: 'Filed text',
      reference: 'Regulator reference (optional)',
      starts: 'Starts the clock of',
      future: 'This time is in the future. Enter when it was sent.',
      beforeStart:
        'This time is before the incident became known, or before the report it follows. Check the date and time.',
      confirm: 'Record submission',
      unapproved: (roles: readonly string[]) =>
        `${roles.join(' and ')} ${roles.length > 1 ? 'have' : 'has'} not approved the text filed`,
      whichFiled: 'Which version was filed',
      filedLatest: (n: number) => `Version ${String(n)}, the latest, awaiting approval`,
      filedApproved: (n: number) => `Version ${String(n)}, approved`,
      unapprovedHelp:
        'Record what happened. Give the reason it was filed without approval; the board and the evidence will show it.',
      fromDrafts:
        'If an approved version was filed, record the submission from the Drafts tab to name it.',
      reason: 'Why it was filed without approval',
      withoutApproval: 'Filed without the approval of',
      reasonRecord: 'Reason',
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
    label: 'Incident views',
    clocks: 'Clocks',
    classify: 'Classify',
    impact: 'Impact',
    drafts: 'Drafts',
    evidence: 'Evidence',
  },
  modal: {
    unreadable:
      'Clockwork could not open this dialog. Close it and try again from the panel; nothing was changed.',
  },
  done: {
    decision: 'Decision recorded. The clocks below are updated.',
    clocksStarted: (count: number, first: string, due: string) =>
      `Decision recorded. ${count === 1 ? '1 clock started' : `${String(count)} clocks started`}. First: ${first}, due ${due}.`,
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
    fact: 'Fact recorded. The assessments are updated.',
    teammate: 'A teammate changed this incident. The board is up to date.',
    dismiss: 'Dismiss',
  },
} as const;
