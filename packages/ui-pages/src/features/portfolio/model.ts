import { DISCLAIMER, type PortfolioIncident, type PortfolioView } from '@clockwork/shared';
import { fromEpochMs, localDateOf, toEpochMs } from '@clockwork/shared/time';
import { PORTFOLIO_COPY } from '../../copy';

const F = PORTFOLIO_COPY.file;

/** A figure whose incidents can be listed (F11: every figure drills down). */
export type FigureId =
  | 'open'
  | 'classified'
  | 'notified'
  | 'onTime'
  | 'late'
  | 'overdue'
  | 'approvals'
  | 'unapproved'
  | `regime:${string}`;

/** The keys of the incidents behind a figure. */
export function figureKeys(view: PortfolioView, id: FigureId): readonly string[] {
  const { figures } = view;
  switch (id) {
    case 'open':
      return figures.withOpenObligations.issueKeys;
    case 'classified':
      return figures.timeToClassify.issueKeys;
    case 'notified':
      return figures.firstNotification.issueKeys;
    case 'onTime':
      return figures.deadlines.onTime.issueKeys;
    case 'late':
      return figures.deadlines.late.issueKeys;
    case 'overdue':
      return figures.deadlines.overdue.issueKeys;
    case 'approvals':
      return figures.approvalLatency.issueKeys;
    case 'unapproved':
      return figures.unapprovedFilings.issueKeys;
    default:
      return figures.regimes.find((r) => `regime:${r.id}` === id)?.issueKeys ?? [];
  }
}

/** The incidents behind a figure, in the report's order; every incident without one. */
export function drillDown(view: PortfolioView, id: FigureId | null): readonly PortfolioIncident[] {
  if (id === null) return view.incidents;
  const keys = new Set(figureKeys(view, id));
  return view.incidents.filter((incident) => keys.has(incident.issueKey));
}

/** Milliseconds as hours with two decimals, for spreadsheets. */
export const hours = (ms: number | null): number | null =>
  ms === null ? null : Math.round(ms / 36_000) / 100;

type Cell = string | number | null;

// Spreadsheets run a cell starting with these as a formula; incident summaries
// are untrusted text, so such a cell is written as plain text (OWASP CSV injection).
const FORMULA = /^[=+\-@\t\r]/;

function csvCell(cell: Cell): string {
  if (cell === null) return '';
  if (typeof cell === 'number') return String(cell);
  const text = FORMULA.test(cell) ? `'${cell}` : cell;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvLine = (cells: readonly Cell[]) => cells.map(csvCell).join(',');
const keys = (list: readonly string[]) => list.join(' ');

function figureRows(view: PortfolioView): Cell[][] {
  const { figures: f, period } = view;
  return [
    [F.period, F.periodValue(period.start, period.end, period.zone), null],
    [F.generated, view.generatedAt, null],
    [F.counted, f.incidents.count, keys(view.incidents.map((i) => i.issueKey))],
    [F.demo, f.incidents.demo, keys(view.incidents.filter((i) => i.demo).map((i) => i.issueKey))],
    [F.drills, view.excluded.drill, null],
    [F.open, f.withOpenObligations.count, keys(f.withOpenObligations.issueKeys)],
    [F.classifyMedian, hours(f.timeToClassify.medianMs), keys(f.timeToClassify.issueKeys)],
    [F.classifyLongest, hours(f.timeToClassify.longestMs), null],
    [F.notified, f.firstNotification.count, keys(f.firstNotification.issueKeys)],
    [F.noticeOnTime, f.firstNotification.onTime, null],
    [F.noticeLate, f.firstNotification.late, null],
    [F.noticeMedian, hours(f.firstNotification.medianAfterAwarenessMs), null],
    [F.noticeMargin, hours(f.firstNotification.medianMarginMs), null],
    [F.deadlinesOnTime, f.deadlines.onTime.count, keys(f.deadlines.onTime.issueKeys)],
    [F.deadlinesLate, f.deadlines.late.count, keys(f.deadlines.late.issueKeys)],
    [F.deadlinesOverdue, f.deadlines.overdue.count, keys(f.deadlines.overdue.issueKeys)],
    [F.approvalMedian, hours(f.approvalLatency.medianMs), keys(f.approvalLatency.issueKeys)],
    [F.approvalLongest, hours(f.approvalLatency.longestMs), null],
    [F.approvalPending, f.approvalLatency.pending, null],
    [F.unapproved, f.unapprovedFilings.count, keys(f.unapprovedFilings.issueKeys)],
    ...f.regimes.map((r): Cell[] => [F.regime(r.shortName), r.count, keys(r.issueKeys)]),
  ];
}

function incidentRow(incident: PortfolioIncident): Cell[] {
  const notice = incident.firstNotification;
  return [
    incident.issueKey,
    incident.summary,
    incident.project.name,
    incident.awarenessAt,
    incident.demo ? F.yes : F.no,
    incident.classifiedAt,
    hours(incident.timeToClassifyMs),
    notice?.title ?? null,
    notice?.counterpart ?? null,
    notice?.submittedAt ?? null,
    notice?.dueAt ?? null,
    hours(notice?.marginMs ?? null),
    incident.deadlines.onTime,
    incident.deadlines.late,
    incident.deadlines.overdue,
    incident.deadlines.open,
    incident.regimes.map((r) => r.shortName).join(' '),
    incident.approvals.latenciesMs.map((ms) => String(hours(ms))).join(' '),
    incident.approvals.pending,
    incident.unapprovedFilings,
  ];
}

/**
 * The report for board packs (F11): the figures with the incidents behind
 * each, a blank line, then one row per incident. Times are UTC instants and
 * spans are hours, so a spreadsheet can compute with them.
 */
export function portfolioCsv(view: PortfolioView): string {
  const lines = [
    csvLine(F.figures),
    ...figureRows(view).map(csvLine),
    '',
    csvLine(F.incidents),
    ...view.incidents.map((incident) => csvLine(incidentRow(incident))),
    '',
    csvLine([DISCLAIMER]),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/** The same report as structured JSON, exactly as the server derived it. */
export function portfolioJson(view: PortfolioView): string {
  const { generatedAt, period, scope, excluded, truncated, figures, incidents } = view;
  const report = { generatedAt, period, scope, excluded, truncated, figures, incidents };
  return `${JSON.stringify({ ...report, disclaimer: DISCLAIMER }, null, 2)}\n`;
}

/** The export's file name, by the period's dates. */
export function exportName(view: PortfolioView, extension: 'csv' | 'json'): string {
  const { start, end } = periodDates(view);
  return F.name(start, end, extension);
}

/** The period as local calendar dates, its last day inclusive (the end is exclusive). */
export function periodDates(view: PortfolioView): { readonly start: string; readonly end: string } {
  const { start, end, zone } = view.period;
  return {
    start: localDateOf(start, zone),
    end: localDateOf(fromEpochMs(toEpochMs(end) - 1), zone),
  };
}
