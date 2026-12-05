import { DRILL_COPY, drillSpan, type DrillReport } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';

// The drill report as a document (F10): what its PDF lays out. Pure, like the
// evidence record: the adapter only writes the lines.

const R = DRILL_COPY.report;

export interface DrillReportDocumentInput {
  readonly issueKey: string;
  readonly summary: string;
  readonly scenarioTitle: string;
  readonly compression: number;
  readonly startedByName: string;
  /** Virtual instants: where the drill started and where it stood still. */
  readonly startedAt: string;
  readonly endedAt: string;
  readonly endReason: keyof typeof DRILL_COPY.endReason;
  readonly report: DrillReport;
  /** The zone times are written in, with UTC beside them. */
  readonly zone: string;
}

export interface DrillReportDocument {
  readonly title: string;
  readonly issueKey: string;
  /** The virtual instant the drill stood still at, for the file's own dates. */
  readonly generatedAt: string;
  readonly meta: readonly (readonly [string, string])[];
  readonly sections: readonly { readonly heading: string; readonly lines: readonly string[] }[];
  readonly footer: string;
}

const spanText = (ms: number | null) => (ms === null ? DRILL_COPY.notReached : drillSpan(ms));

/** The report in words: who ran which scenario, the team's pace, each deadline, each chase. */
export function drillReportDocument(input: DrillReportDocumentInput): DrillReportDocument {
  const at = (iso: string) => formatDual(iso, input.zone);
  const { report } = input;
  const { approvals } = report;
  return {
    title: R.title(input.issueKey),
    issueKey: input.issueKey,
    generatedAt: report.endedAt,
    meta: [
      [R.scenario, input.scenarioTitle],
      [R.incident, `${input.issueKey} · ${input.summary}`],
      [R.clocks, DRILL_COPY.compression(input.compression)],
      [R.startedBy, input.startedByName],
      [R.started, at(input.startedAt)],
      [R.ended, at(input.endedAt)],
      [R.why, DRILL_COPY.endReason[input.endReason]],
    ],
    sections: [
      {
        heading: R.pace,
        lines: [
          R.virtualNote,
          `${R.timeToClassify}: ${spanText(report.timeToClassifyMs)}`,
          `${R.timeToFirstNotice}: ${spanText(report.timeToFirstNoticeMs)}`,
          `${R.approvals}: ${
            approvals.averageMs === null || approvals.longestMs === null
              ? R.noApprovals
              : R.approvalsValue(
                  approvals.count,
                  drillSpan(approvals.averageMs),
                  drillSpan(approvals.longestMs),
                )
          }`,
        ],
      },
      {
        heading: R.obligations,
        lines: report.obligations.map(
          (o) =>
            `${o.title} (${o.counterpart}): ${R.obligationLine(
              DRILL_COPY.result[o.result],
              o.dueAt === null ? null : at(o.dueAt),
              o.submittedAt === null ? null : at(o.submittedAt),
            )}`,
        ),
      },
      {
        heading: R.escalations,
        lines: report.escalations.map((e) => R.escalationLine(e.title, e.threshold, at(e.at))),
      },
    ],
    footer: R.footer,
  };
}
