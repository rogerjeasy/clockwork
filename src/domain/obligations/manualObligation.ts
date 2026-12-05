import { DEFAULT_ESCALATION_THRESHOLDS } from '@clockwork/shared/rules';
import { manualObligationKey, type EvaluateInput, type ManualObligation } from './records';
import { adjustDue, deriveState, type ObligationView, type RegimeRef } from './view';

const MANUAL_REGIME: RegimeRef = {
  id: 'manual',
  version: '1',
  name: 'Manual obligation',
  shortName: 'Manual',
};

/** The view of a hand-added obligation: tracked, escalated and evidenced like any other. */
export function manualObligation(manual: ManualObligation, input: EvaluateInput): ObligationView {
  const { incident, now } = input;
  const key = manualObligationKey(manual.id);
  // A hand-set due time is not a statutory clock, so it is never paused, only extended.
  const { dueAt, adjustments } = adjustDue(manual.dueAt, {
    key,
    clockId: null,
    pausable: false,
    ...incident,
    now,
    zone: 'UTC',
    oralLimitDays: null,
  });
  const window = { clockId: 'manual', startedAt: manual.createdAt, dueAt };
  const derived = deriveState({
    submitted: incident.submissions.some((submission) => submission.obligationKey === key),
    notRequired: false,
    missedBeforeDowngrade: false,
    awaitingDecision: false,
    activePause: adjustments.activePause,
    window,
    mode: 'hard',
    thresholds: DEFAULT_ESCALATION_THRESHOLDS,
    now,
  });
  return {
    key,
    entityId: null,
    regime: MANUAL_REGIME,
    kind: 'manual',
    label: manual.label,
    counterpart: { kind: 'party', name: manual.counterpart },
    ownerRole: null,
    ownerAccount: manual.ownerAccount,
    approvals: [],
    decisionKind: null,
    awaitingDecision: false,
    decision: null,
    missedBeforeDowngrade: null,
    state: derived.state,
    timing: derived.timing,
    startedAt: manual.createdAt,
    dueAt,
    mode: 'hard',
    pausable: false,
    dependsOn: null,
    clocks: [],
    source: {
      kind: 'manual',
      createdBy: manual.createdBy,
      createdAt: manual.createdAt,
      ...(manual.contractId !== undefined && { contractId: manual.contractId }),
    },
    adjustments,
    relief: null,
    escalation: { thresholds: DEFAULT_ESCALATION_THRESHOLDS, crossed: derived.crossed, window },
  };
}
