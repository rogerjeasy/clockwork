import { isIncidentFactPath, type Regime } from '@clockwork/shared/rules';
import type { DecisionBasis } from '../classify/basis';
import type { EnteredFact, FactValue } from '../classify/facts';
import type { RecordChange } from '../evidence/changes';
import type { ObligationState, ObligationView } from '../obligations/view';

// The past incidents of the Northwind demo (F12, ADR-38): each is played to a
// finished state one change at a time, against the same engine the board
// uses, so the history stays consistent with whatever regimes this version
// ships. Every change says it is demo data and is recorded by the app, never
// in a person's name, at the time the demo runs.

/** How one past incident ends: the outcome per regime; any other regime is decided not notifiable. */
export interface HistoryPlan {
  readonly outcomes: Readonly<Record<string, string>>;
}

/** A fact the story states, entered once. */
export interface StoryFact {
  readonly path: string;
  readonly entityId: string | null;
  readonly value: FactValue;
}

export interface HistoryInput {
  readonly obligations: readonly ObligationView[];
  readonly regimes: readonly Regime[];
  readonly plan: HistoryPlan;
  /** The app's own account: the demo acts as Clockwork, never as a person. */
  readonly actor: string;
  readonly at: string;
  readonly basis: (regimeId: string, entityIds: readonly string[]) => DecisionBasis | null;
  readonly newId: () => string;
}

const DECIDED =
  'Demo data: recorded by Clockwork’s Northwind demo to give the site a past incident. No person made this decision.';
const FILED =
  'Demo data: recorded by Clockwork’s Northwind demo. Nothing was sent to anyone; there was no notice to approve.';
const ENTERED = 'Demo data: a fact from the Northwind demo’s fictional story.';

// Clocks that are counting: a demo past incident files each one as soon as it runs.
const FILEABLE: readonly ObligationState[] = [
  'running',
  'due_soon',
  'overdue',
  'target',
  'target_passed',
];

function outcomeFor(regime: Regime, plan: HistoryPlan): string | undefined {
  const { outcomes } = regime.trigger;
  const planned = outcomes.find((o) => o.id === plan.outcomes[regime.id]);
  return (planned ?? outcomes.find((o) => !o.notifiable) ?? outcomes[0])?.id;
}

function decision(input: HistoryInput, obligation: ObligationView): RecordChange | null {
  const regime = input.regimes.find((r) => r.id === obligation.regime.id);
  const outcome = regime && outcomeFor(regime, input.plan);
  if (!regime || outcome === undefined || obligation.entityId === null) return null;
  const entityIds = [obligation.entityId];
  const basis = input.basis(regime.id, entityIds);
  return {
    kind: 'decision',
    rationale: DECIDED,
    decision: {
      id: input.newId(),
      regimeId: regime.id,
      entityIds,
      kind: regime.trigger.decision_kind,
      outcome,
      decidedAt: input.at,
      decidedBy: input.actor,
      ...(basis && { basis }),
    },
  };
}

function submission(input: HistoryInput, obligation: ObligationView, n: number): RecordChange {
  return {
    kind: 'submission',
    submission: {
      id: input.newId(),
      obligationKey: obligation.key,
      submittedAt: input.at,
      recordedAt: input.at,
      recordedBy: input.actor,
      channel: obligation.counterpart.kind === 'party' ? 'email' : 'portal',
      reference: `DEMO-${String(n).padStart(4, '0')}`,
      ...(obligation.approvals.length > 0 && {
        unapproved: { roles: obligation.approvals, reason: FILED },
      }),
    },
  };
}

/**
 * The next change that moves a past incident towards its planned end: a
 * decision for the first obligation awaiting one, else a filing for the first
 * clock that runs; null once every obligation it can settle is settled.
 */
export function nextHistoryChange(input: HistoryInput): RecordChange | null {
  for (const obligation of input.obligations) {
    if (!obligation.awaitingDecision || obligation.decisionKind === null) continue;
    const change = decision(input, obligation);
    if (change) return change;
  }
  const filed = input.obligations.filter((o) => o.state === 'submitted').length;
  const due = input.obligations.find((o) => !o.awaitingDecision && FILEABLE.includes(o.state));
  return due ? submission(input, due, filed + 1) : null;
}

/** The story's facts not entered yet, as changes by the app, each marked as demo data. */
export function pendingFacts(
  story: readonly StoryFact[],
  entered: readonly EnteredFact[],
  actor: string,
  at: string,
): RecordChange[] {
  return story.flatMap((fact): RecordChange[] => {
    const { path } = fact;
    if (!isIncidentFactPath(path)) return [];
    const done = entered.some((e) => e.path === path && e.entityId === fact.entityId);
    if (done) return [];
    return [
      {
        kind: 'fact',
        fact: {
          path,
          entityId: fact.entityId,
          entry: { kind: 'value', value: fact.value },
          note: ENTERED,
          by: actor,
          at,
        },
      },
    ];
  });
}
