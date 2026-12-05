import type { PortfolioIncident } from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import type { ApprovalRequest, DraftApproval } from '../drafts/approvals';
import { stillOwed } from '../obligations/closing';
import type { IncidentRecords, Submission } from '../obligations/records';
import { counterpartName, obligationTitle, type ObligationView } from '../obligations/view';

/** One incident's own figures, as the report's row shows them. */
export type IncidentMetrics = Omit<
  PortfolioIncident,
  'issueKey' | 'summary' | 'project' | 'awarenessAt' | 'demo'
>;

export interface IncidentMetricsInput {
  readonly awarenessAt: string;
  readonly records: IncidentRecords;
  readonly approvals: readonly DraftApproval[];
  readonly requests: readonly ApprovalRequest[];
  /** The incident evaluated now, with the same `evaluate()` as its board. */
  readonly obligations: readonly ObligationView[];
  readonly regimes: readonly Regime[];
}

const ms = (iso: string) => toEpochMs(iso);
const byTime =
  <T>(at: (item: T) => string) =>
  (a: T, b: T) =>
    ms(at(a)) - ms(at(b));

/** The earliest filing of each obligation: the one that met or missed its deadline. */
function firstFilings(submissions: readonly Submission[]): Map<string, Submission> {
  const first = new Map<string, Submission>();
  for (const submission of submissions.toSorted(byTime((s) => s.submittedAt))) {
    if (!first.has(submission.obligationKey)) first.set(submission.obligationKey, submission);
  }
  return first;
}

function firstNotification(
  input: IncidentMetricsInput,
  filings: ReadonlyMap<string, Submission>,
): IncidentMetrics['firstNotification'] {
  // Filings are in time order; one for an obligation this version no longer
  // evaluates (a regime withdrawn) cannot be measured against a deadline.
  for (const submission of filings.values()) {
    const obligation = input.obligations.find((o) => o.key === submission.obligationKey);
    if (!obligation) continue;
    const dueAt = obligation.mode === 'hard' ? obligation.dueAt : null;
    return {
      title: obligationTitle(obligation),
      counterpart: counterpartName(obligation),
      submittedAt: submission.submittedAt,
      dueAt,
      afterAwarenessMs: Math.max(0, ms(submission.submittedAt) - ms(input.awarenessAt)),
      marginMs: dueAt === null ? null : ms(dueAt) - ms(submission.submittedAt),
    };
  }
  return null;
}

/**
 * Statutory deadlines met, missed and running late (soft clocks have none). A
 * deadline missed before a downgrade counts as late: it was owed and not met.
 */
function deadlines(
  input: IncidentMetricsInput,
  filings: ReadonlyMap<string, Submission>,
): IncidentMetrics['deadlines'] {
  const tally = { onTime: 0, late: 0, overdue: 0, open: 0 };
  for (const obligation of input.obligations) {
    if (stillOwed(obligation)) tally.open += 1;
    if (obligation.mode !== 'hard' || obligation.dueAt === null) continue;
    const filed = filings.get(obligation.key);
    if (filed) {
      if (ms(filed.submittedAt) <= ms(obligation.dueAt)) tally.onTime += 1;
      else tally.late += 1;
    } else if (obligation.missedBeforeDowngrade !== null) tally.late += 1;
    else if (obligation.state === 'overdue') tally.overdue += 1;
  }
  return tally;
}

/** Regimes whose latest decision for some legal entity is a notifiable outcome. */
function triggeredRegimes(input: IncidentMetricsInput): IncidentMetrics['regimes'] {
  const latest = new Map<string, string>();
  for (const decision of input.records.decisions.toSorted(byTime((d) => d.decidedAt))) {
    for (const entityId of decision.entityIds) {
      latest.set(`${decision.regimeId}|${entityId}`, decision.outcome);
    }
  }
  return input.regimes
    .filter((regime) =>
      regime.trigger.outcomes.some(
        (outcome) =>
          outcome.notifiable &&
          [...latest].some(([key, id]) => key.startsWith(`${regime.id}|`) && id === outcome.id),
      ),
    )
    .map((regime) => ({ id: regime.id, shortName: regime.short_name }));
}

/** When some version of a notice first carried every approval its rule requires. */
function fullyApprovedAt(
  obligation: ObligationView,
  approvals: readonly DraftApproval[],
  from: string,
): number | null {
  const mine = approvals.filter((a) => a.obligationKey === obligation.key);
  let earliest: number | null = null;
  for (const version of new Set(mine.map((a) => a.version))) {
    const times = obligation.approvals.map((role) =>
      Math.min(
        ...mine.filter((a) => a.version === version && a.role === role).map((a) => ms(a.at)),
      ),
    );
    const at = Math.max(...times);
    if (Number.isFinite(at) && at >= ms(from) && (earliest === null || at < earliest)) {
      earliest = at;
    }
  }
  return earliest;
}

/** From the first request for approval of a notice to its first fully approved version. */
function approvalLatency(input: IncidentMetricsInput): IncidentMetrics['approvals'] {
  const latenciesMs: number[] = [];
  let pending = 0;
  for (const obligation of input.obligations) {
    if (obligation.approvals.length === 0) continue;
    const request = input.requests
      .filter((r) => r.obligationKey === obligation.key)
      .toSorted(byTime((r) => r.at))[0];
    if (!request) continue;
    const approvedAt = fullyApprovedAt(obligation, input.approvals, request.at);
    if (approvedAt !== null) latenciesMs.push(approvedAt - ms(request.at));
    // Filed without the approval: counted as a filing without approval instead.
    else if (stillOwed(obligation)) pending += 1;
  }
  return { latenciesMs, pending };
}

/**
 * One incident's figures for the portfolio (PRODUCT.md F11), derived from its
 * evidence (ADR-20) and its evaluation now; nothing is stored.
 */
export function incidentMetrics(input: IncidentMetricsInput): IncidentMetrics {
  const classifiedAt =
    input.records.decisions.toSorted(byTime((d) => d.decidedAt))[0]?.decidedAt ?? null;
  const filings = firstFilings(input.records.submissions);
  return {
    classifiedAt,
    timeToClassifyMs:
      classifiedAt === null ? null : Math.max(0, ms(classifiedAt) - ms(input.awarenessAt)),
    firstNotification: firstNotification(input, filings),
    deadlines: deadlines(input, filings),
    regimes: triggeredRegimes(input),
    approvals: approvalLatency(input),
    unapprovedFilings: input.records.submissions.filter((s) => s.unapproved !== undefined).length,
  };
}
