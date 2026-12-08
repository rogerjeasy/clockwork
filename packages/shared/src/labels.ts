import type { SignalKind } from './contracts/v1/awareness';
import type { ObligationState } from './contracts/v1/board';

/**
 * An obligation's state in words (DESIGN.md §2): the panel's lozenges and the
 * regulatory brief's lines (ADR-46) say it the same way.
 */
export const OBLIGATION_STATE_LABELS = {
  needs_decision: 'Needs decision',
  not_started: 'Not started',
  running: 'Running',
  due_soon: 'Due soon',
  overdue: 'Overdue',
  paused: 'Paused',
  target: 'Target',
  target_passed: 'Target passed',
  submitted: 'Submitted',
  amended: 'Amended',
  not_required: 'Not required',
} as const satisfies Record<ObligationState, string>;

/** What a sign of awareness is (F13), as the awareness review and the brief name it. */
export const SIGNAL_KIND_LABELS = {
  'incident.created': 'Ticket raised',
  'issue.linked_created': 'Linked issue raised',
  'stated.time': 'Time written by a person',
  'alert.created': 'Alert opened',
  'alert.acknowledged': 'Alert acknowledged',
  'page.created': 'Page created',
  'pr.opened': 'Pull request opened',
  'deployment.started': 'Deployment',
} as const satisfies Record<SignalKind, string>;

/**
 * Jira labels Clockwork puts on the incidents it creates, so every surface can
 * tell them apart: Drill Mode's rehearsals (F10) and the demo seed's (F12).
 */
export const CLOCKWORK_LABELS = {
  drill: 'clockwork-drill',
  demo: 'clockwork-demo',
} as const;
