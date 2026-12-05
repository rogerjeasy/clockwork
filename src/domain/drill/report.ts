import { thresholdCrossedAt } from '../escalation/escalations';
import type { DrillReport, DrillResult } from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';
import type { DraftApproval } from '../drafts/approvals';
import type { DraftVersion } from '../drafts/draft';
import type { RecordChange } from '../evidence/changes';
import type { Decision } from '../obligations/decisions';
import type { Submission } from '../obligations/records';
import { counterpartName, obligationTitle, type ObligationView } from '../obligations/view';

// The drill report (F10): how the team did against the drill's virtual
// deadlines. Pure, from the incident's evidence and its evaluation at the
// instant the drill stood still; every span is virtual time.

export interface DrillReportInput {
  readonly awarenessAt: string;
  /** The virtual instant the drill stood still at. */
  readonly endedAt: string;
  /** Every obligation, evaluated at `endedAt`. */
  readonly obligations: readonly ObligationView[];
  readonly decisions: readonly Decision[];
  readonly submissions: readonly Submission[];
  readonly drafts: readonly DraftVersion[];
  readonly approvals: readonly DraftApproval[];
  /** The incident's events with the time each was recorded, oldest first. */
  readonly events: readonly { readonly change: RecordChange | null; readonly at: string }[];
}

const span = (from: string, to: string) => Math.max(0, toEpochMs(to) - toEpochMs(from));

function resultOf(obligation: ObligationView, filed: Submission | undefined): DrillResult {
  if (filed) {
    const { dueAt } = obligation;
    return dueAt !== null && filed.submittedAt > dueAt ? 'late' : 'met';
  }
  if (obligation.state === 'not_required') return 'not_required';
  // A deadline missed before a downgrade reads as overdue (deriveState), so it counts as missed.
  return obligation.state === 'overdue' ? 'missed' : 'open';
}

function earliest(instants: readonly string[]): string | null {
  return instants.toSorted()[0] ?? null;
}

function approvalSpans(input: DrillReportInput): number[] {
  return input.approvals.flatMap((approval) => {
    const saved = input.drafts.find(
      (d) => d.obligationKey === approval.obligationKey && d.version === approval.version,
    );
    return saved ? [span(saved.savedAt, approval.at)] : [];
  });
}

/** How the drill went: each obligation against its virtual deadline, and the team's pace. */
export function drillReport(input: DrillReportInput): DrillReport {
  const titles = new Map(input.obligations.map((o) => [o.key, obligationTitle(o)]));
  const classified = earliest(input.decisions.map((d) => d.decidedAt));
  const firstNotice = earliest(input.submissions.map((s) => s.submittedAt));
  const spans = approvalSpans(input);
  return {
    endedAt: input.endedAt,
    obligations: input.obligations.map((obligation) => {
      const filed = input.submissions.findLast((s) => s.obligationKey === obligation.key);
      return {
        key: obligation.key,
        title: obligationTitle(obligation),
        counterpart: counterpartName(obligation),
        dueAt: obligation.dueAt,
        submittedAt: filed?.submittedAt ?? null,
        result: resultOf(obligation, filed),
      };
    }),
    timeToClassifyMs: classified === null ? null : span(input.awarenessAt, classified),
    timeToFirstNoticeMs: firstNotice === null ? null : span(input.awarenessAt, firstNotice),
    approvals: {
      count: spans.length,
      averageMs:
        spans.length === 0 ? null : Math.round(spans.reduce((a, b) => a + b, 0) / spans.length),
      longestMs: spans.length === 0 ? null : Math.max(...spans),
    },
    // When each threshold was crossed, which a beat may notice a little later.
    escalations: input.events
      .flatMap(({ change }) =>
        change?.kind === 'escalation'
          ? [
              {
                title: titles.get(change.obligationKey) ?? change.obligationKey,
                threshold: change.threshold,
                at: thresholdCrossedAt(change, change.threshold),
              },
            ]
          : [],
      )
      .toSorted((a, b) => a.at.localeCompare(b.at)),
  };
}
