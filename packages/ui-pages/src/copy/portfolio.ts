import type { PortfolioPeriod } from '@clockwork/shared';
import { plural } from './plural';

const incidents = (count: number) => plural(count, 'incident', 'incidents');

/** Copy for the Portfolio page and its exports (F11, DESIGN.md S10 "Metrics", §7). */
export const PORTFOLIO_COPY = {
  title: 'Portfolio',
  period: {
    label: 'Period',
    options: {
      last_30_days: 'Last 30 days',
      last_90_days: 'Last 90 days',
      last_12_months: 'Last 12 months',
      quarter_to_date: 'This quarter',
      previous_quarter: 'Last quarter',
      year_to_date: 'This year',
      previous_year: 'Last year',
    } satisfies Record<PortfolioPeriod, string>,
  },
  covers: (count: number, start: string, end: string, zone: string) =>
    `${incidents(count)} created ${start} to ${end} (${zone}) that you can open in Jira. Every figure is derived from their evidence, evaluated now.`,
  scopeProjects:
    'Only incidents in projects where you hold the Compliance Owner, Executive or Auditor role are counted.',
  drills: (count: number) =>
    `${plural(count, 'drill incident', 'drill incidents')} left out: rehearsals never count.`,
  demo: (count: number) =>
    `${plural(count, 'demo incident is', 'demo incidents are')} counted and marked Demo.`,
  noAccess:
    'The portfolio is for Compliance Owners, Executives, Auditors and Jira admins. Ask your Jira admin to map you to one of these roles on Apps › Clockwork › Setup, under Roles.',
  notConfigured: {
    title: 'Clockwork is not set up yet',
    description:
      'Without an entity profile no clock runs, so there is nothing to report. Set up the profile on Apps › Clockwork › Entity profile.',
  },
  empty: {
    title: 'No incidents in this period',
    description: 'Choose a longer period. Drill incidents never count.',
  },
  truncated: {
    title: 'Only the newest incidents are counted',
    body: (limit: number) =>
      `This period has more than ${String(limit)} incidents you can open; the newest ${String(limit)} are counted. Choose a shorter period for complete figures.`,
  },
  export: { csv: 'Export CSV', json: 'Export JSON' },
  file: {
    name: (start: string, end: string, extension: 'csv' | 'json') =>
      `clockwork-portfolio-${start}-to-${end}.${extension}`,
    figures: ['Figure', 'Value', 'Incidents'],
    period: 'Period',
    periodValue: (start: string, end: string, zone: string) => `${start} to ${end} (${zone})`,
    generated: 'Generated (UTC)',
    counted: 'Incidents counted',
    demo: 'Demo incidents counted',
    drills: 'Drill incidents left out',
    open: 'Incidents with open obligations',
    classifyMedian: 'Time to classify, median (hours)',
    classifyLongest: 'Time to classify, longest (hours)',
    notified: 'Incidents with a notice filed',
    noticeOnTime: 'First notice on time',
    noticeLate: 'First notice late',
    noticeMedian: 'First notice, median after awareness (hours)',
    noticeMargin: 'First notice, median margin to its deadline (hours)',
    deadlinesOnTime: 'Deadlines met on time',
    deadlinesLate: 'Deadlines late or missed',
    deadlinesOverdue: 'Deadlines overdue now',
    approvalMedian: 'Approval latency, median (hours)',
    approvalLongest: 'Approval latency, longest (hours)',
    approvalPending: 'Approvals still waiting',
    unapproved: 'Notices filed without approval',
    regime: (name: string) => `Incidents triggering ${name}`,
    incidents: [
      'Incident',
      'Summary',
      'Project',
      'Awareness (UTC)',
      'Demo',
      'First decision (UTC)',
      'Time to classify (hours)',
      'First notice',
      'First notice to',
      'First notice filed (UTC)',
      'First notice due (UTC)',
      'Margin (hours)',
      'Deadlines met on time',
      'Deadlines late or missed',
      'Deadlines overdue now',
      'Open obligations',
      'Regimes triggered',
      'Approval latencies (hours)',
      'Approvals waiting',
      'Filed without approval',
    ],
    yes: 'yes',
    no: 'no',
  },
  none: 'None yet',
  tiles: {
    open: {
      label: 'Incidents with open obligations',
      value: (count: number, of: number) => `${String(count)} of ${String(of)}`,
      detail: 'Still owe a decision or a notice.',
    },
    classify: {
      label: 'Time to classify',
      detail: (count: number, longest: string) =>
        `Median from awareness to the first decision, over ${incidents(count)}. Longest: ${longest}.`,
      none: 'No decision recorded in this period.',
    },
    firstNotice: {
      label: 'First notification',
      value: (onTime: number, of: number) => `${String(onTime)} of ${String(of)} on time`,
      detail: (median: string, margin: string | null) =>
        `Median ${median} after awareness${margin === null ? '' : `; median ${margin}`}. Measured against the deadline of the notice filed first.`,
      none: 'No notice filed in this period.',
    },
    deadlines: {
      label: 'Statutory deadlines',
      value: (onTime: number, of: number) => `${String(onTime)} of ${String(of)} met on time`,
      onTime: 'Met on time',
      late: 'Late or missed',
      overdue: 'Overdue now',
      detail: 'Counted per notice; a deadline missed before a downgrade counts as missed.',
    },
    approval: {
      label: 'Approval latency',
      detail: (count: number, longest: string, pending: number) =>
        `Median from the request to full approval, over ${plural(count, 'notice', 'notices')}. Longest: ${longest}. ${String(pending)} still waiting.`,
      pendingOnly: (pending: number) =>
        `No notice fully approved yet; ${String(pending)} still waiting.`,
      none: 'Nobody asked for an approval in this period.',
    },
    unapproved: {
      label: 'Filed without approval',
      detail:
        'Notices filed without the approvals their rule requires, each with the reason given.',
    },
  },
  margin: (span: string, late: boolean) => (late ? `${span} late` : `${span} to spare`),
  show: (count: number) => `Show the ${incidents(count)}`,
  showing: (label: string) => `Incidents behind: ${label}`,
  showAll: 'Show all incidents',
  regimes: {
    title: 'Regimes most triggered',
    meter: (name: string, count: number, of: number) =>
      `${name}: ${String(count)} of ${incidents(of)}`,
    count: incidents,
    none: 'No regime was found notifiable in this period.',
  },
  table: {
    label: 'Incidents in the period',
    columns: {
      incident: 'Incident',
      awareness: 'Awareness',
      classify: 'Classified in',
      firstNotice: 'First notice',
      deadlines: 'Deadlines',
      approval: 'Approval',
      unapproved: 'Filed without approval',
    },
    demo: 'Demo',
    notDecided: 'Not decided',
    noNotice: 'None filed',
    noDeadline: 'No statutory deadline',
    deadlines: (onTime: number, late: number, overdue: number, open: number) =>
      `${String(onTime)} on time · ${String(late)} late · ${String(overdue)} overdue · ${String(open)} open`,
    approvalPending: (count: number) => `${String(count)} waiting`,
    noApproval: 'None asked',
  },
} as const;
