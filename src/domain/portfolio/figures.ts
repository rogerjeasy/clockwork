import type { PortfolioFigures, PortfolioIncident } from '@clockwork/shared';

/** The middle value, the mean of the two middle ones for an even count; null when empty. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  // Both indices are within the non-empty array, so neither reads undefined.
  const at = (index: number) => Number(sorted[index]);
  return sorted.length % 2 === 1 ? at(middle) : Math.round((at(middle - 1) + at(middle)) / 2);
}

const longest = (values: readonly number[]) => (values.length === 0 ? null : Math.max(...values));

/** A count of the incidents that match, and their keys for drilling down. */
function tally(incidents: readonly PortfolioIncident[], match: (i: PortfolioIncident) => boolean) {
  const behind = incidents.filter(match).map((incident) => incident.issueKey);
  return { count: behind.length, issueKeys: behind };
}

/** Counts summed over incidents, with the incidents contributing at least one. */
function summed(incidents: readonly PortfolioIncident[], of: (i: PortfolioIncident) => number) {
  return {
    count: incidents.reduce((sum, incident) => sum + of(incident), 0),
    issueKeys: incidents.filter((incident) => of(incident) > 0).map((i) => i.issueKey),
  };
}

function regimes(incidents: readonly PortfolioIncident[]): PortfolioFigures['regimes'] {
  const found = new Map<string, { shortName: string; issueKeys: string[] }>();
  for (const incident of incidents) {
    for (const regime of incident.regimes) {
      const entry = found.get(regime.id) ?? { shortName: regime.shortName, issueKeys: [] };
      entry.issueKeys.push(incident.issueKey);
      found.set(regime.id, entry);
    }
  }
  return [...found]
    .map(([id, entry]) => ({ id, ...entry, count: entry.issueKeys.length }))
    .toSorted((a, b) => b.count - a.count || a.shortName.localeCompare(b.shortName));
}

/**
 * The portfolio's figures (PRODUCT.md F11), each with the incidents behind it,
 * summarised from the incidents' own figures so the two can never disagree.
 */
export function portfolioFigures(incidents: readonly PortfolioIncident[]): PortfolioFigures {
  const classified = incidents.flatMap((i) =>
    i.timeToClassifyMs === null ? [] : [i.timeToClassifyMs],
  );
  const notified = incidents.flatMap((i) => (i.firstNotification ? [i.firstNotification] : []));
  const margins = notified.flatMap((n) => (n.marginMs === null ? [] : [n.marginMs]));
  const latencies = incidents.flatMap((i) => i.approvals.latenciesMs);
  return {
    incidents: { count: incidents.length, demo: incidents.filter((i) => i.demo).length },
    withOpenObligations: tally(incidents, (i) => i.deadlines.open > 0),
    timeToClassify: {
      ...tally(incidents, (i) => i.timeToClassifyMs !== null),
      medianMs: median(classified),
      longestMs: longest(classified),
    },
    firstNotification: {
      ...tally(incidents, (i) => i.firstNotification !== null),
      onTime: margins.filter((margin) => margin >= 0).length,
      late: margins.filter((margin) => margin < 0).length,
      medianAfterAwarenessMs: median(notified.map((n) => n.afterAwarenessMs)),
      medianMarginMs: median(margins),
    },
    deadlines: {
      onTime: summed(incidents, (i) => i.deadlines.onTime),
      late: summed(incidents, (i) => i.deadlines.late),
      overdue: summed(incidents, (i) => i.deadlines.overdue),
    },
    approvalLatency: {
      ...tally(incidents, (i) => i.approvals.latenciesMs.length > 0 || i.approvals.pending > 0),
      count: latencies.length,
      medianMs: median(latencies),
      longestMs: longest(latencies),
      pending: incidents.reduce((sum, incident) => sum + incident.approvals.pending, 0),
    },
    unapprovedFilings: summed(incidents, (i) => i.unapprovedFilings),
    regimes: regimes(incidents),
  };
}
