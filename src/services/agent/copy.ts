// The words the Rovo agent and MCP tools hand to a model (F8, F9): the one copy
// catalogue of the agent's answers. Facts and times come from the services;
// these say where to act and who acts. "Proposal" and "Confirmed by", never
// "AI decided" (DESIGN.md §7).

const panel = (issueKey: string, tab: string) => `Jira › ${issueKey} › Clockwork panel › ${tab}`;
// A next action names a few facts; the Classify tab lists every one.
const FACTS_NAMED = 6;
const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const AGENT_COPY = {
  where: {
    clocks: (issueKey: string) => panel(issueKey, 'Clocks tab'),
    classify: (issueKey: string) => panel(issueKey, 'Classify tab'),
    impact: (issueKey: string) => panel(issueKey, 'Impact tab'),
    drafts: (issueKey: string, title: string) => `${panel(issueKey, 'Drafts tab')} › ${title}`,
    evidence: (issueKey: string) => panel(issueKey, 'Evidence tab'),
    profile: 'Jira › Apps › Clockwork › Entity profile',
    wall: 'Jira › Apps › Clockwork › Obligations',
  },
  owner: {
    admin: 'A Jira admin, or a Compliance Owner',
    responder: 'A responder who can edit the incident',
    jiraAdmin: 'Your Jira admin',
    anyOf: (roles: readonly string[]) => roles.join(' or '),
    named: (role: string, person: string | null) => (person ? `${role} (${person})` : role),
    unnamed: 'someone whose name Jira did not give',
  },
  next: {
    setUpProfile: 'Set up the entity profile, so Clockwork knows which regimes apply',
    decide: (regime: string, entities: string) =>
      `Confirm or reject the ${regime} classification${entities ? ` for ${entities}` : ''}`,
    draft: (title: string) => `Draft and save the ${title}`,
    /** ADR-49: what an agent says after proposing fact values. */
    reviewFactProposals: (n: number, where: string) =>
      `${plural(n, 'fact proposal now waits', 'fact proposals now wait')} in ${where}: a person who may enter facts accepts or dismisses each. No fact, decision or clock changed.`,
    noFactProposals: (refused: number) =>
      `Nothing was recorded: ${plural(refused, 'proposal was', 'proposals were')} refused, each with its reason. Quote the incident word for word and try again, or leave the fact to a person.`,
    reviewProposal: (field: string, title: string) =>
      `Read the proposed words for "${field}" in the ${title}, then accept or dismiss them`,
    approve: (title: string, roles: readonly string[]) =>
      `Get the ${title} approved by the ${roles.join(' and the ')}`,
    file: (title: string, counterpart: string, due: string | null) =>
      `File the ${title} with ${counterpart}${due ? ` by ${due}` : ''}, then record the submission`,
    nothingOpen:
      'Nothing is open: keep the incident’s facts current, as a later decision can start new clocks',
    enterFacts: (facts: readonly string[]) =>
      `Enter the missing facts: ${facts.slice(0, FACTS_NAMED).join(', ')}${
        facts.length > FACTS_NAMED ? `, and ${String(facts.length - FACTS_NAMED)} more` : ''
      }`,
    checkIncidents: (regime: string) =>
      `Check open incidents against the ${regime} tests and confirm each decision`,
    workNotices: (regimes: readonly string[]) =>
      regimes.length === 1
        ? `The ${regimes.join('')} decision is recorded: work through the notices it started`
        : 'Every regime is decided: work through the notices the decisions started',
    recordServices: 'Record the services this incident affects',
    checkClassification: 'Check each regime’s classification against what the incident touches',
    fillFields: (n: number, title: string) =>
      `Fill ${plural(n, 'required field', 'required fields')} of the ${title}, then save it`,
    saveDraft: (title: string) => `Review the ${title}, save it and request approval`,
    reviewChanges: (title: string) =>
      `Review what changed, then save the ${title} and have it approved before filing`,
    downloadPack: 'Download the evidence pack for the supervisor or auditor',
    nothingRecorded:
      'Nothing is recorded yet: the evidence starts with the first fact, decision or draft',
    reportBrokenChain:
      'Stop relying on this evidence: tell your Jira admin the chain failed verification, and keep the evidence pack you hold',
  },
  notes: {
    drill: 'DRILL: this incident is a Drill Mode rehearsal. Its clocks are not real obligations.',
    zoneUnknown: 'Jira gave no time zone for you or the site, so times are in UTC.',
    siteUnknown: 'Clockwork could not read the site’s address, so there are no links.',
    noProfile:
      'Clockwork has no entity profile yet, so no regime applies and no clock runs until one is set up.',
    truncated: (
      shown: number,
      max: number,
      omitted: { readonly incidents: number; readonly obligations: number },
    ) =>
      `The ${String(shown)} most urgent incidents are listed with ${String(max)} open obligations; ${String(omitted.obligations)} more obligations, on ${String(omitted.incidents)} incidents not listed and on those listed, are on the Obligations page.`,
    wallTruncated:
      'Only the most recent incidents were searched; the Obligations page shows every one.',
    peopleUnavailable: 'Names could not be read, so owners are shown by role only.',
    regulatorMissing: (regulator: string) =>
      `The entity profile does not name the regulator "${regulator}" yet.`,
    noBaseline:
      'Nothing filed names a saved version of this notice or the one it follows, so there is nothing to compare with yet.',
    notSaved: 'Nothing is saved yet: this is the notice as Clockwork fills it from the facts now.',
    nothingSaved: 'This answer saved nothing and changed nothing in Clockwork.',
    proposalOnly:
      'This recorded a proposal only: the notice, its deadlines and every clock are unchanged until a person accepts the words in the Drafts tab.',
    timeBeforeAwareness:
      'The words state a time before the awareness the clocks count from. Check it with the team: if it is right, awareness may need reviewing in the Clocks tab.',
    truncatedValue: '…',
  },
  gaps: {
    no_services_recorded: 'No affected services are recorded, so every legal entity is evaluated.',
    unknown_service: (name: string) =>
      `The recorded service "${name}" is no longer in the catalogue.`,
    unknown_entity: (service: string, entity: string) =>
      `Service "${service}" names legal entity "${entity}", which the profile lacks.`,
    customer_country_unknown: (n: number) =>
      `${plural(n, 'customer has', 'customers have')} no country recorded.`,
    organization_not_in_catalogue: (n: number) =>
      `${plural(n, 'organisation named on the incident is', 'organisations named on the incident are')} not in Clockwork’s catalogue.`,
    organizations_unreadable: 'The incident’s Organizations field could not be read.',
    regulator_missing: (regulator: string, entity: string) =>
      `No regulator "${regulator}" is named for ${entity} in the entity profile.`,
  },
  supplyAt: {
    incident: 'the incident in Jira',
    profile: 'the Entity profile',
    impact: 'the Impact tab',
    classify: 'the Classify tab',
    decision: 'the classification decision',
    submission: 'the earlier submission, on the Clocks tab',
    typed: 'the Drafts tab: a person types it',
  },
  clock: {
    unit: {
      hours: ['hour', 'hours'],
      calendar_days: ['calendar day', 'calendar days'],
      business_days: ['business day', 'business days'],
      months: ['month', 'months'],
    },
    anchor: {
      awareness: 'from awareness of the incident',
      decision: 'from the classification decision',
      submission: (kind: string) => `from the filing of the ${kind}`,
    },
    atTime: (time: string) => `, due at ${time} local time`,
    calendar: (calendar: string) => `, skipping ${calendar}`,
    backstop: '; a backstop that governs only until the decision is recorded',
    soft: '; a target, not a statutory deadline',
    pausable: '; may be paused',
  },
  errors: {
    noIncident: 'Which incident? Give its Jira key, such as INC-412.',
    unknownObligation: (issueKey: string) =>
      `${issueKey} owes no such notice now. Call cw-list-obligations for its notices and their ids.`,
    unknownRegime: (ref: string, known: string) =>
      `Clockwork has no regime "${ref}". It knows: ${known}.`,
    noSuchNotice: (issueKey: string, kind: string) =>
      `${issueKey} owes no notice of kind "${kind}". Call cw-list-obligations for its notices.`,
    ambiguousNotice: (issueKey: string, choices: string) =>
      `${issueKey} owes more than one such notice. Call again with one obligationId: ${choices}.`,
  },
  chainBreak: {
    sequence_gap: 'An event is missing from the sequence.',
    broken_link: 'An event does not link to the one before it.',
    hash_mismatch: 'An event no longer matches the hash it was stored with.',
  },
  regulator: (regime: string) => `The ${regime} authority each entity's profile names`,
  disclaimerSuffix: 'Who decides is named in each answer; Clockwork never decides for them.',
} as const;
