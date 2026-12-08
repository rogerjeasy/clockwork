import { plural } from './copy/plural';
import { ROLE_LABELS } from '@clockwork/shared';

export { CATALOGUE_COPY } from './copy/catalogue';
export { DRILLS_COPY } from './copy/drills';
export { REGIMES_COPY } from './copy/regimes';
export { SETTINGS_COPY } from './copy/settings';
export { PORTFOLIO_COPY } from './copy/portfolio';

/** Copy for the pages across incidents (DESIGN.md S9, S10, §7). Shared strings live in @clockwork/ui-shared. */
export const PAGES_COPY = {
  wall: {
    title: 'Obligations across incidents',
    views: {
      attention: 'Needs attention',
      due24h: 'Due in 24 h',
      undecided: 'Awaiting decision',
      approval: 'Awaiting approval',
      all: 'All open',
    },
    viewTab: (label: string, count: number) => `${label} (${String(count)})`,
    /** Names the group of view buttons that stands in for the tabs on compact widths. */
    viewChoice: 'View',
    empty: {
      attention: {
        title: 'Nothing needs attention',
        description: 'No deadline is overdue or due soon, and every incident has its decisions.',
      },
      due24h: {
        title: 'Nothing due in the next 24 hours',
        description: 'Deadlines further out are under All open.',
      },
      undecided: {
        title: 'Every incident has its decisions',
        description:
          'Incidents that still need a classification or materiality decision appear here.',
      },
      approval: {
        title: 'No notice is waiting for approval',
        description:
          'Notices saved in an incident’s Drafts tab that still need an approval appear here.',
      },
      all: {
        title: 'No open obligations',
        description:
          'Clockwork watches incidents created in the last 90 days, and older ones with recent activity.',
      },
    },
  },
  project: {
    title: (project: string) => `Regulatory clocks in ${project}`,
    titleLoading: 'Regulatory clocks',
    empty: {
      title: 'No open obligations in this project',
      description:
        'Clockwork watches this project’s incidents created in the last 90 days, and older ones with recent activity.',
    },
    worstFilter: {
      label: 'State',
      all: 'All',
      overdue: 'Overdue',
      needs_decision: 'Needs decision',
      due_soon: 'Due soon',
    },
  },
  columns: {
    incident: 'Incident',
    obligation: 'Obligation',
    state: 'State',
    timeLeft: 'Time left',
    due: 'Due',
    owner: 'Owner',
    decisions: 'Decisions',
    open: 'Open',
    next: 'Next deadline',
  },
  row: {
    decisionNeeded: (regimes: string) => `Decision needed · ${regimes}`,
    ifNotifiable: 'if notifiable',
    noClock: 'No clock running yet',
    decided: (regime: string, outcome: string) => `${regime}: ${outcome}`,
    forEntities: (text: string, entities: string) => `${text} (${entities})`,
    namedOwner: 'Named owner',
    undecided: (regimes: string) => `Decision needed: ${regimes}`,
    openCount: (count: number) => plural(count, 'obligation', 'obligations'),
    none: '—',
  },
  filters: {
    regime: 'Regime',
    allRegimes: 'All',
    project: 'Project',
    allProjects: 'All',
    mine: 'Mine',
    // Drills are left out of every view unless asked for (F10).
    drills: 'Drills',
  },
  refresh: 'Refresh',
  updated: 'Updated',
  truncated: {
    title: 'Not every incident is shown',
    body: (limit: number) =>
      `More incidents qualified than one read covers: Clockwork shows the ${String(limit)} most recently created, and the ${String(limit)} older ones most recently active.`,
    projectHint: 'A project’s Clockwork page reads that project’s incidents alone.',
  },
  namesUnavailable: {
    title: 'Names unavailable',
    body: 'Jira did not share people’s names with you, so owners show as their role.',
  },
  noMatch: {
    title: 'Nothing matches these filters',
    description: 'Clear a filter to see more.',
  },
  notConfigured: {
    title: 'Clockwork is not set up yet',
    description:
      'No entity profile yet, so no clock runs. A Jira admin loads the Northwind demo or sets Clockwork up on Apps › Clockwork › Setup.',
  /** Moves the Jira page to Apps › Clockwork › Setup. */
  openSetup: 'Open Setup',
  },
  readiness: {
    title: 'Project readiness',
    ok: 'Ready',
    missing: 'Needs attention',
    items: {
      profile: {
        ok: 'Entity profile set up',
        missing:
          'No entity profile. Describe your legal entities on Apps › Clockwork › Entity profile, or load the Northwind demo on Apps › Clockwork › Setup.',
      },
      catalogue: {
        ok: 'Impact catalogue loaded',
        missing:
          'No impact catalogue, so affected customers and contracts are unknown. Describe them on Apps › Clockwork › Services and customers, or load the Northwind demo on Apps › Clockwork › Setup.',
      },
      issue_types: {
        ok: 'Incident issue type in use',
        missing:
          'This project has no Incident issue type, so the Clockwork panel never appears here. Add it in Project settings › Issue types.',
      },
    },
  },
  roles: ROLE_LABELS,
} as const;
