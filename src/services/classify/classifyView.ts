import type { ClassifyView } from '@clockwork/shared';
import { isIncidentFactPath, type DecisionKind, type Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { previewDecision, type Classification } from '../../domain/classify/classification';
import { isEntityScoped, type FactValue } from '../../domain/classify/facts';
import type { EvaluateInput } from '../../domain/evaluate';
import type { JiraUser } from '../../ports/jira';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { effectiveAwareness } from '../../domain/awareness/effective';
import { factProposalViews, withProposalSources } from './factProposals';

const KINDS: readonly DecisionKind[] = ['classification', 'materiality', 'data_risk'];

function citationOf(regime: Regime, id: string): { ref: string; url: string } {
  // The rule document's validation guarantees every citation id resolves.
  const citation = regime.citations.find((candidate) => candidate.id === id);
  return { ref: citation?.ref ?? id, url: citation?.url ?? 'https://eur-lex.europa.eu' };
}

function latestDecision(
  snapshot: IncidentSnapshot,
  regimeId: string,
): ClassifyView['regimes'][number]['decision'] {
  const decision = snapshot.records.decisions.filter((d) => d.regimeId === regimeId).at(-1);
  return decision
    ? {
        outcome: decision.outcome,
        decidedAt: decision.decidedAt,
        decidedBy: decision.decidedBy,
        entityIds: [...decision.entityIds],
      }
    : null;
}

/** A fact value as the contract carries it: a set becomes a plain array. */
function wireValue(value: FactValue | null): ClassifyView['facts'][number]['value'] {
  return typeof value === 'object' && value !== null ? [...value] : value;
}

/** Maps a classification to the Classify tab's contract (F2 §8.3). */
export function toClassifyView(args: {
  readonly snapshot: IncidentSnapshot;
  readonly classification: Classification;
  readonly evaluateInput: EvaluateInput | null;
  readonly people: readonly JiraUser[];
}): ClassifyView {
  const { snapshot, classification, evaluateInput } = args;
  const entityIds = new Set(
    classification.regimes.flatMap((r) => r.entities.map(({ entity }) => entity.id)),
  );
  return {
    issueKey: snapshot.issue.key,
    generatedAt: snapshot.now,
    awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
    factsHash: classification.factsHash,
    entities: (snapshot.profile?.entities ?? [])
      .filter((entity) => entityIds.has(entity.id))
      .map(({ id, name }) => ({ id, name })),
    facts: withProposalSources(
      snapshot,
      classification.facts.map((fact) => ({ ...fact, value: wireValue(fact.value) })),
    ),
    regimes: classification.regimes.map(({ regime, checklist, entities }) => {
      const applies = entities.map(({ entity }) => entity.id);
      return {
        regimeId: regime.id,
        version: regime.version,
        name: regime.name,
        shortName: regime.short_name,
        decisionKind: regime.trigger.decision_kind,
        reading: checklist.reading ?? null,
        notes: (checklist.notes ?? []).map((note) => ({
          text: note.text,
          citation: citationOf(regime, note.citation),
        })),
        tests: checklist.tests.map((test) => ({
          id: test.id,
          label: test.label,
          citation: citationOf(regime, test.citation),
        })),
        assessments: entities.map(({ entity, assessment }) => ({
          entityId: entity.id,
          verdict: assessment.verdict,
          suggestedOutcome: assessment.suggestedOutcome,
          pointsTowards: [...assessment.pointsTowards],
          missingFacts: assessment.missingFacts.filter(isIncidentFactPath).map((path) => ({
            path,
            entityId: isEntityScoped(path) ? entity.id : null,
          })),
          tests: assessment.tests.map((test) => ({
            id: test.id,
            status: test.status,
            facts: [...test.facts],
          })),
        })),
        decision: latestDecision(snapshot, regime.id),
        outcomes: regime.trigger.outcomes.map((outcome) => ({
          ...outcome,
          starts: evaluateInput
            ? previewDecision(evaluateInput, {
                regimeId: regime.id,
                outcome: outcome.id,
                entityIds: applies,
                decidedAt: snapshot.now,
              })
            : [],
        })),
      };
    }),
    proposals: factProposalViews(snapshot, classification.facts),
    people: [...args.people],
    access: {
      canEnterFacts: allows('facts.enter', snapshot.access),
      decisionKinds: KINDS.filter((kind) => allows('decision.record', snapshot.access, kind)),
    },
  };
}
