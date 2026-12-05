import { DEMO_LABEL, type SeedNote, type SeedView } from '@clockwork/shared';
import { list, plural } from './plural';

type StepId = SeedView['steps'][number]['id'];
type StepStatus = SeedView['steps'][number]['status'];

/** Copy for the site's readiness and the Northwind demo on the Setup page (F12, DESIGN.md S11). */
export const SEED_COPY = {
  site: {
    title: 'Incident project',
    found: (names: readonly string[]) =>
      `Clockwork runs on ${list(names)}, ${names.length === 1 ? 'a Jira Service Management project' : 'Jira Service Management projects'} with an Incident work type.`,
    none: 'No Jira Service Management project with an Incident work type yet, so Clockwork’s panel and clocks have nowhere to run. Create one here: Clockwork makes an IT service management project with you as its lead. Or create it in Jira (Projects, Create project, IT service management), then check again.',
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
    body: 'Clockwork’s Rovo agent and actions work wherever Rovo is on for this site. Clockwork cannot tell from inside Jira whether it is; everything else works without it.',
  },
  demo: {
    title: 'Northwind demo',
    intro: `Loads Northwind, a fictional payments group, so you can try Clockwork end to end: its entity profile, services and customers as JSM organisations, roles for a one-person site, a live DORA incident and two past incidents with a resolved history. Every incident it creates is labelled ${DEMO_LABEL}, and its evidence says it is demo data.`,
    project: 'Load into',
    needsProject: 'Create an incident project first.',
    start: 'Load the demo',
    resume: 'Resume',
    resumeRemove: 'Resume removing',
    remove: 'Remove demo data',
    confirmTitle: 'Remove the demo?',
    removeIntro: `Clockwork deletes the incidents it created, unless people have worked on them since (edited, commented, added sub-tasks or took the ${DEMO_LABEL} label off), moves their Confluence record pages to the trash, deletes the JSM organisations it created, and puts back the catalogue and role mapping if nobody changed them since. It keeps the entity profile, which incidents’ evidence may refer to.`,
    confirm: 'Remove',
    cancel: 'Cancel',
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
      'Approving a notice takes a second person: nobody may approve what they drafted. Invite a colleague and map them to Legal Approver to try approvals.',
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
      left_in_jira: `People worked on a demo incident (edited it, commented, added sub-tasks or took the ${DEMO_LABEL} label off), so it stays in Jira. Delete it there if you no longer need it.`,
      edited: 'Someone changed it after the demo, so it stays as they left it.',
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
