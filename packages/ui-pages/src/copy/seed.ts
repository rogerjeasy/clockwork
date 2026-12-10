import {
  CLOCKWORK_LABELS,
  SEED_OWN_DATA_MESSAGES,
  type SeedNote,
  type SeedView,
} from '@clockwork/shared';
import { list, plural } from './plural';

type StepId = SeedView['steps'][number]['id'];
type StepStatus = SeedView['steps'][number]['status'];

/** Copy for the site's readiness and the Northwind demo on the Setup page (F12, DESIGN.md S11). */
export const SEED_COPY = {
  site: {
    title: 'Incident project',
    found: (names: readonly string[]) =>
      `Clockwork runs on ${list(names)}, ${names.length === 1 ? 'a Jira Service Management project' : 'Jira Service Management projects'} with an Incident work type.`,
    none: 'No service project with an Incident work type yet, so clocks have nowhere to run. Create one here (you become its lead), or in Jira, then check again.',
    unavailable: 'Jira did not list its projects just now. Check again in a moment.',
    name: 'Project name',
    key: 'Project key',
    keyHelp: '2 to 10 capital letters or digits, starting with a letter.',
    defaultName: 'Incidents',
    defaultKey: 'INC',
    create: 'Create the project',
    recheck: 'Check again',
  },
  rovo: {
    title: 'Rovo',
    // The agent ships with the app; Forge offers no way to tell whether Rovo is on, so this informs.
    body: 'Ask the “Clockwork” Rovo agent what an incident owes, by when, and what is missing. It works wherever Rovo is on; everything else works without it.',
  },
  // ADR-46: a rule is the customer's to create, and Forge cannot read rules, so this informs.
  automation: {
    title: 'Automation: brief every new incident',
    body: 'Optional. Posts Clockwork’s regulatory brief as an internal comment on each new incident: what it owes, by when, and who acts next. Jira › Project settings › Automation › Create rule › When: Work item created (Incident type) › Then: “Clockwork: Post the regulatory brief”. The brief changes no clock, decision or notice.',
  },
  /** The Automation action's config form (ADR-46), shown in Jira's rule editor. */
  automationConfig: {
    title: 'Post the regulatory brief',
    intro:
      'Posts Clockwork’s current obligations for the incident as an internal comment: due times, states, owners, decisions needed and the next action. It changes no clock, decision or notice, and posts nothing when the last brief already says the same.',
    incident: 'Incident',
    incidentHelp:
      'The incident to brief. Keep {{issue.key}} for the work item that started the rule.',
    incidentDefault: '{{issue.key}}',
    incidentMissing: 'Enter an incident key, or {{issue.key}}.',
    actor: 'Clockwork reads the incident as the rule’s actor, who must be able to view it.',
  },
  demo: {
    title: 'Northwind demo',
    intro: `Loads Northwind, a fictional payments group: three legal entities, services, customers, a live DORA incident and two past ones. Everything it creates is labelled ${CLOCKWORK_LABELS.demo}.`,
    project: 'Load into',
    needsProject: 'Create an incident project first.',
    /** Shown instead of the start button: the same words the server refuses with. */
    ownData: SEED_OWN_DATA_MESSAGES,
    start: 'Load the demo',
    resume: 'Resume',
    resumeRemove: 'Resume removing',
    remove: 'Remove demo data',
    confirmTitle: 'Remove the demo?',
    removeIntro:
      'Clockwork takes away what the demo made, unless people have worked on it since. Deleted incidents cannot be restored.',
    removedHeading: 'Removed',
    keptHeading: 'Kept',
    removed: {
      incidents: (keys: readonly string[]) =>
        keys.length === 0 ? 'Any demo incident still in Jira' : `The demo incidents ${list(keys)}`,
      records: 'Their Confluence record pages, moved to the trash',
      organizations: 'The JSM organisations the demo created',
      settings: 'The services and customers catalogue and the role mapping the demo saved',
    },
    kept: [
      'An incident someone edited, commented on, added sub-tasks to or recorded anything on in Clockwork',
      'An organisation with customers, on another service desk or named on other requests, and every organisation that existed before the demo',
      'A catalogue or role mapping someone changed after the demo saved it',
      'The Northwind entity profile, which incidents’ evidence may refer to',
    ],
    unreadable: 'This dialog could not open. Close it and try again from the Setup page.',
    confirm: 'Remove',
    cancel: 'Cancel',
    close: 'Close',
    someone: 'Someone',
    requested: (name: string, project: string | null) =>
      project === null ? `Asked for by ${name}` : `Asked for by ${name}, in ${project}`,
    status: {
      none: '',
      queued: 'Waiting to start…',
      running: 'Loading the demo…',
      stalled: 'The demo stopped answering. Resume to carry on from where it stopped.',
      done: 'Demo loaded.',
      attention: 'Demo loaded. Some steps need you; see below.',
      failed: 'A step failed. Resume to carry on from it.',
      removing: 'Removing the demo…',
      removed: 'Demo removed.',
    } satisfies Record<SeedView['status'], string>,
    profileKept:
      'The Northwind entity profile stays. Replace it with your own entities on the entity profile page.',
    fourEyes:
      'Approving a notice takes a second person: nobody may approve what they drafted. On demo data alone, you may approve your own text with four-eyes waived, and the evidence records it. To see four-eyes hold, invite a colleague and map them to Legal Approver.',
    steps: {
      profile: 'Entity profile',
      catalogue: 'Services and customers',
      organizations: 'JSM organisations',
      roles: 'Roles for a one-person site',
      live: 'Live incident: card authorisation failures',
      history: 'Two past incidents',
      record: 'Confluence record',
      issues: 'Demo incidents',
      records: 'Record pages',
    } satisfies Record<StepId, string>,
    stepStatus: {
      pending: 'Waiting',
      running: 'Working',
      done: 'Done',
      skipped: 'Nothing to do',
      attention: 'Needs you',
      failed: 'Failed',
    } satisfies Record<StepStatus, string>,
    count: (n: number) => plural(n, 'item', 'items'),
    notes: {
      own_profile:
        'This site has its own entity profile, so the demo stops here rather than mix with it.',
      own_catalogue:
        'This site describes its own services and customers, so the demo stops here rather than mix with them.',
      no_service_desk:
        'The project has no service desk, so the customers are not JSM organisations.',
      not_permitted: 'Jira did not let Clockwork do this. A Jira admin can do it by hand.',
      already_mapped: 'Already mapped.',
      no_admin_role:
        'This site has no Administrators project role. Map the roles on the Roles tab.',
      reused: 'Already in place.',
      not_resolved:
        'A past incident could not be moved to a done status; its workflow needs a person.',
      not_connected:
        'Clockwork cannot reach Confluence, so the record waits. Connect Confluence and it follows.',
      left_in_jira:
        'People worked on a demo incident (edited it, commented, added sub-tasks or recorded something on it in Clockwork), so it stays in Jira. Delete it there if you no longer need it.',
      in_use:
        'An organisation the demo created now has customers, is on another service desk or is named on other requests, so it stays.',
      edited: 'Someone changed it after the demo, so it stays as they left it.',
      required_field:
        'Jira needs fields the demo cannot fill to create an incident in this project. Make them optional, or load the demo into another project, then resume. Jira said:',
      failed: 'Something went wrong. Resume to try this step again.',
    } satisfies Record<SeedNote, string>,
    incidents: 'Demo incidents',
    incidentRole: {
      live: 'Live incident',
      history_major: 'Past major incident',
      history_minor: 'Past minor incident',
    } satisfies Record<SeedView['incidents'][number]['role'], string>,
  },
} as const;
