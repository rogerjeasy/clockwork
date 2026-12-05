import { DRILL_COPY } from '@clockwork/shared';
import { plural } from './plural';

/** Copy for the Drills page (F10, DESIGN.md §7). The report's own words are in @clockwork/shared. */
export const DRILLS_COPY = {
  title: 'Drills',
  intro:
    'Rehearse an incident before a real one: Clockwork opens a real Jira incident marked DRILL, and its clocks run faster than real time. Escalations, drafts, approvals and filings all happen for real, and none of it is owed to anyone.',
  notConfigured: {
    title: 'Set up the entity profile first',
    description:
      'A drill starts the clocks your entity profile says an incident would start. Set it up under Entity profile, or load the demo profile.',
  },
  start: {
    heading: 'Start a drill',
    scenario: 'Scenario',
    entity: 'Legal entity',
    allEntities: 'All legal entities',
    compression: 'Clock speed',
    compressionOption: (n: number) =>
      `${String(n)}× · 1 real minute is ${n >= 60 ? plural(n / 60, 'hour', 'hours') : plural(n, 'minute', 'minutes')}`,
    project: 'Project',
    projectHelp: 'The incident is created here, and only people who can see it see the drill.',
    button: 'Start drill',
    started: (key: string) =>
      `Drill started: ${key}. Open the incident and run it as you would a real one.`,
    // The server offers only projects the caller may run a drill in, so no
    // project and no role read the same: both causes are named.
    noAccess: {
      title: 'Only Compliance Owners and Jira admins can start a drill',
      description:
        'A drill is started in a project with an incident issue type, such as a Jira Service Management project, by its Compliance Owner or a Jira admin. Ask your Jira admin for the role, or to start the drill for you. You can still follow the drills you can see below.',
    },
  },
  running: {
    heading: 'Running',
    none: 'No drill is running.',
  },
  past: {
    heading: 'Past drills',
    empty: {
      title: 'No drills yet',
      description: 'Start one above. Its report appears here when it ends.',
    },
  },
  columns: {
    incident: 'Incident',
    scenario: 'Scenario',
    clocks: 'Clocks',
    started: 'Started',
    stops: 'Stops at the latest',
    outcome: 'Outcome',
    actions: 'Actions',
  },
  startedBy: (name: string) => `Started by ${name}`,
  someone: 'someone',
  end: {
    button: 'End drill',
    label: (key: string) => `End drill ${key}`,
    confirm: 'End it now? Its clocks stop and its report is written.',
    yes: 'End drill',
    no: 'Keep running',
  },
  outcome: (met: number, missed: number, total: number) =>
    `${String(met)} of ${String(total)} met${missed > 0 ? `, ${String(missed)} missed` : ''}`,
  report: {
    open: 'Report',
    openLabel: (key: string) => `Report for drill ${key}`,
    close: 'Back to drills',
    pdf: 'Download PDF',
    json: 'Download JSON',
    downloaded: (filename: string) => `Downloaded ${filename}.`,
    columns: {
      obligation: 'Obligation',
      result: 'Result',
      due: 'Virtual deadline',
      filed: 'Filed',
    },
  },
  endReason: DRILL_COPY.endReason,
  namesUnavailable: {
    title: 'Names are unavailable',
    body: 'Jira would not show who started each drill. Everything else is here.',
  },
} as const;
