import type { RecurringView } from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import { effectiveAwareness } from '../../domain/awareness/effective';
import type { EnteredFact } from '../../domain/classify/facts';
import {
  assessRecurring,
  recurringWindowStart,
  ROOT_CAUSE_FACT,
  type PastIncident,
  type RecurringEntity,
} from '../../domain/classify/recurring';
import type { IncidentHistoryPort } from '../../ports/jira';
import { createIncidentReader, type IncidentReaderDeps } from '../incident/incidentReader';

export interface RecurringServiceDeps extends IncidentReaderDeps {
  /** Acts as the user: only incidents the caller may open are compared. */
  readonly history: IncidentHistoryPort;
}

/** Recurring incidents of one incident (ADR-54). */
export interface RecurringService {
  get(issueKey: string, accountId: string): Promise<RecurringView>;
}

// One search, within a resolver's time budget; more than this many incidents
// in six months is reported as capped rather than read in pages.
const LIMIT = 100;

/** The root cause a person last recorded on an incident; null if none, or marked unknown. */
function latestRootCause(facts: readonly EnteredFact[]): string | null {
  const entry = facts.filter((fact) => fact.path === ROOT_CAUSE_FACT).at(-1)?.entry;
  return entry?.kind === 'value' && typeof entry.value === 'string' ? entry.value : null;
}

function entityView(entity: RecurringEntity): RecurringView['regimes'][number]['entities'][number] {
  const none = { occurrences: [], facts: [], verdict: null, tests: [] };
  if (entity.status !== 'too_few' && entity.status !== 'assessed') return { ...entity, ...none };
  if (entity.status === 'too_few')
    return { ...none, ...entity, occurrences: [...entity.occurrences] };
  const { assessment } = entity;
  return {
    entityId: entity.entityId,
    status: entity.status,
    occurrences: [...entity.occurrences],
    facts: entity.facts.map((fact) => ({
      ...fact,
      // A set is the one object a fact value can be; Array.isArray would widen it to any[].
      value: typeof fact.value === 'object' && fact.value !== null ? [...fact.value] : fact.value,
    })),
    verdict: assessment.verdict,
    tests: assessment.tests.map(({ id, status }) => ({ id, status })),
  };
}

/**
 * Recurring incidents (ADR-54, DORA RTS 2024/1772 Art. 8(2)): this incident
 * with the others of the same apparent root cause, read as the caller, each
 * bringing the facts its not-major decision rested on. A read; the person
 * records the decision on the Classify tab.
 */
export function createRecurringService(deps: RecurringServiceDeps): RecurringService {
  const reader = createIncidentReader(deps);

  async function others(
    regimes: readonly Regime[],
    exclude: string,
    now: string,
  ): Promise<{ readonly incidents: readonly PastIncident[]; readonly capped: boolean }> {
    const start = regimes
      .flatMap((regime) =>
        regime.trigger.recurring ? [recurringWindowStart(regime.trigger.recurring, now)] : [],
      )
      .toSorted((a, b) => toEpochMs(a) - toEpochMs(b))[0];
    if (start === undefined) return { incidents: [], capped: false };
    const found = await deps.history.createdBetween(start, now, LIMIT);
    const candidates = found.incidents.filter((incident) => incident.id !== exclude);
    const reports = await deps.incidents.loadReports(candidates.map((incident) => incident.id));
    const incidents = candidates.flatMap((incident, index): PastIncident[] => {
      const report = reports[index];
      // A drill by its own chain's record, never by the label anyone can add (ADR-39).
      if (!report || report.records.drill) return [];
      return [
        {
          issueKey: incident.key,
          awarenessAt: effectiveAwareness(incident.createdAt, report.records),
          decisions: report.records.decisions,
          rootCause: latestRootCause(report.facts),
        },
      ];
    });
    return { incidents, capped: found.capped };
  }

  return {
    async get(issueKey, accountId) {
      const snapshot = await reader.read(issueKey, accountId);
      const classification = reader.classificationOf(snapshot);
      const counting = snapshot.records.drill
        ? []
        : classification.regimes.filter(({ regime }) => regime.trigger.recurring);
      const rootCause = classification.facts.find((fact) => fact.path === ROOT_CAUSE_FACT)?.value;
      const past =
        typeof rootCause === 'string'
          ? await others(
              counting.map(({ regime }) => regime),
              snapshot.issue.id,
              snapshot.now,
            )
          : { incidents: [], capped: false };
      const current = {
        issueKey: snapshot.issue.key,
        awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
        facts: classification.facts,
        decisions: snapshot.records.decisions,
      };
      return {
        issueKey: snapshot.issue.key,
        generatedAt: snapshot.now,
        capped: past.capped,
        regimes: counting.flatMap(({ regime, entities }) => {
          const rule = regime.trigger.recurring;
          const result = assessRecurring({
            regime,
            entities: entities.map(({ entity }) => entity),
            current,
            others: past.incidents,
            now: snapshot.now,
          });
          const citation = regime.citations.find(({ id }) => id === rule?.citation);
          const outcome = regime.trigger.outcomes.find(({ id }) => id === rule?.outcome);
          if (!rule || !result || !citation || !outcome) return [];
          return [
            {
              regimeId: regime.id,
              shortName: regime.short_name,
              outcome: outcome.id,
              outcomeLabel: outcome.label,
              rootCause: result.rootCause,
              windowStart: result.windowStart,
              windowMonths: rule.window_months,
              minOccurrences: rule.min_occurrences,
              citation: { ref: citation.ref, url: citation.url },
              entities: result.entities.map(entityView),
            },
          ];
        }),
      };
    },
  };
}
