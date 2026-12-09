import {
  ROLE_LABELS,
  type ClassifyView,
  type NextAction,
  type RegimeStanding,
} from '@clockwork/shared';
import { INCIDENT_FACTS, isIncidentFactPath } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { fillsItself } from '../../domain/classify/factProposals';
import { AGENT_COPY } from './copy';
import { entityName } from './obligations';
import { namesOf, rolesAdmittedBy, type Presenter } from './present';

type ViewRegime = ClassifyView['regimes'][number];

/** A fact as people know it: its label from the fact vocabulary. */
export function factLabel(path: string): string {
  return isIncidentFactPath(path) ? INCIDENT_FACTS[path].label : path;
}

/** Who may confirm a regime's decision, by the policy the server enforces. */
export function whoDecides(kind: ViewRegime['decisionKind']): string[] {
  return rolesAdmittedBy((facts) => allows('decision.record', facts, kind));
}

/**
 * One regime's standing for an incident, read from the Classify tab's view:
 * the decision when there is one, each entity's assessment against the law's
 * tests, and what confirming each outcome would start.
 */
export function regimeStanding(
  p: Presenter,
  view: ClassifyView,
  regime: ViewRegime,
): RegimeStanding {
  const person = namesOf(view.people);
  const entity = entityName(view);
  const outcomeLabel = (id: string) => regime.outcomes.find((o) => o.id === id)?.label ?? id;
  const { decision } = regime;
  return {
    regimeId: regime.regimeId,
    name: regime.name,
    shortName: regime.shortName,
    decisionKind: regime.decisionKind,
    whoDecides: whoDecides(regime.decisionKind),
    decision: decision && {
      outcome: outcomeLabel(decision.outcome),
      notifiable: regime.outcomes.some((o) => o.id === decision.outcome && o.notifiable),
      at: p.time(decision.decidedAt),
      by: person(decision.decidedBy) ?? AGENT_COPY.owner.unnamed,
      entities: decision.entityIds.map(entity),
    },
    reading: regime.reading,
    assessments: regime.assessments.map((assessment) => ({
      entity: entity(assessment.entityId),
      verdict: assessment.verdict,
      suggestedOutcome: assessment.suggestedOutcome && outcomeLabel(assessment.suggestedOutcome),
      tests: assessment.tests.flatMap((test) => {
        const known = regime.tests.find((t) => t.id === test.id);
        return known
          ? [{ label: known.label, status: test.status, citation: known.citation.ref }]
          : [];
      }),
      missingFacts: [...new Set(assessment.missingFacts.map((fact) => factLabel(fact.path)))],
    })),
    outcomes: regime.outcomes.map((o) => ({
      label: o.label,
      notifiable: o.notifiable,
      starts: o.starts.map((start) => ({
        notice: start.label,
        counterpart: start.counterpart,
        due: p.time(start.dueAt),
      })),
    })),
  };
}

/**
 * What to do next about classification: set up the profile, enter the facts
 * a test still waits on, confirm a decision, or work through the notices the
 * decisions started.
 */
export function classificationNextAction(view: ClassifyView): NextAction {
  const where = AGENT_COPY.where.classify(view.issueKey);
  if (view.regimes.length === 0) {
    return {
      action: AGENT_COPY.next.setUpProfile,
      owner: AGENT_COPY.owner.admin,
      where: AGENT_COPY.where.profile,
    };
  }
  const undecided = view.regimes.filter((r) => r.decision === null);
  const missing = [
    ...new Set(
      undecided.flatMap((r) =>
        r.assessments
          .filter((a) => a.verdict === 'unknown')
          .flatMap((a) => a.missingFacts.map((f) => factLabel(f.path))),
      ),
    ),
  ];
  if (missing.length > 0) {
    return {
      action: AGENT_COPY.next.enterFacts(missing),
      owner: AGENT_COPY.owner.responder,
      where,
    };
  }
  const [next] = undecided;
  if (next) {
    return {
      action: AGENT_COPY.next.decide(
        next.shortName,
        next.assessments.map((a) => entityName(view)(a.entityId)).join(', '),
      ),
      owner: AGENT_COPY.owner.anyOf(whoDecides(next.decisionKind)),
      where,
    };
  }
  return {
    action: AGENT_COPY.next.workNotices(view.regimes.map((r) => r.shortName)),
    owner: ROLE_LABELS.compliance,
    where: AGENT_COPY.where.clocks(view.issueKey),
  };
}

/**
 * The facts an agent may propose a value for (ADR-49): each the checklists
 * read that Clockwork does not fill itself, with what its value must be.
 */
function proposable(view: ClassifyView) {
  return view.facts.flatMap((fact) => {
    const { path } = fact;
    if (!isIncidentFactPath(path) || fillsItself({ path, source: fact.source })) return [];
    const definition = INCIDENT_FACTS[path];
    return [
      {
        factPath: path,
        entityId: fact.entityId,
        label: definition.label,
        type: definition.type,
        unit: 'unit' in definition ? definition.unit : null,
        choices: 'options' in definition ? definition.options.map((option) => option.id) : null,
        recorded: fact.source.kind === 'entered',
      },
    ];
  });
}

/** How many facts are known, which are not yet, and which an agent may propose. */
export function factsSummary(view: ClassifyView) {
  return {
    known: view.facts.filter((fact) => fact.value !== null).length,
    unknown: [
      ...new Set(view.facts.filter((fact) => fact.value === null).map((f) => factLabel(f.path))),
    ],
    proposable: proposable(view).slice(0, 100),
  };
}
