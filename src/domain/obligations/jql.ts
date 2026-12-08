import { isSettled, STATE_URGENCY } from '@clockwork/shared/clock';
import { fromEpochMs, toEpochMs } from '@clockwork/shared/time';
import type { ObligationState, ObligationView } from './view';

/**
 * The issue property Clockwork keeps an incident's state in, which the
 * `cw-jql` module indexes for JQL (ADR-46). Beside `clockwork.drill` and
 * `clockwork.demo`, the stamps Clockwork already writes on issues.
 */
export const STATE_PROPERTY = 'clockwork.state';

/** An incident's one state: its most urgent open obligation's, or how it stands without one. */
export type IncidentState = ObligationState | 'all_filed' | 'none';

/**
 * What JQL sees of an incident (ADR-46): derived state only, never incident
 * text, a decision's grounds or a notice's words, because anyone who may
 * browse the issue can read its properties.
 */
export interface JqlDocument {
  readonly schemaVersion: 1;
  readonly state: IncidentState;
  /** The earliest due time an open clock counts toward; absent when none does. */
  readonly nextDue?: string;
  /** The short names of the regimes with obligations here, sorted: DORA, GDPR, SEC 8-K. */
  readonly regimes: readonly string[];
  /** How many obligations are not yet filed or found not required. */
  readonly open: number;
}

/** What the document reads from each evaluated obligation. */
export type JqlObligation = Pick<
  ObligationView,
  'regime' | 'state' | 'timing' | 'dueAt' | 'source'
>;

const URGENCY: readonly string[] = STATE_URGENCY;
const urgency = (state: ObligationState) => URGENCY.indexOf(state);

// Jira indexes a date property written as yyyy-MM-ddTHH:mm:ss with a zone;
// milliseconds are not among its documented formats.
const jiraDate = (ms: number) => `${fromEpochMs(ms).slice(0, 19)}Z`;

function stateOf(obligations: readonly JqlObligation[], open: readonly JqlObligation[]) {
  const [first, ...rest] = open;
  if (!first) return obligations.length === 0 ? 'none' : 'all_filed';
  return rest.reduce<ObligationState>(
    (worst, { state }) => (urgency(state) < urgency(worst) ? state : worst),
    first.state,
  );
}

/**
 * The incident's state as JQL indexes it, from the same evaluation the board
 * shows. Equal boards give equal documents, whatever the obligations' order,
 * so a hash of the document says whether Jira's copy is current.
 */
export function jqlDocument(obligations: readonly JqlObligation[]): JqlDocument {
  const open = obligations.filter((obligation) => !isSettled(obligation.state));
  const regimes = new Set(
    obligations
      .filter((obligation) => obligation.source.kind === 'rule')
      .map((obligation) => obligation.regime.shortName),
  );
  const due = open.flatMap(({ timing, dueAt }) =>
    timing !== null && dueAt !== null ? [toEpochMs(dueAt)] : [],
  );
  return {
    schemaVersion: 1,
    state: stateOf(obligations, open),
    ...(due.length > 0 && { nextDue: jiraDate(Math.min(...due)) }),
    regimes: [...regimes].toSorted(),
    open: open.length,
  };
}
