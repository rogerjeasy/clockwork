import { ROLE_LABELS, type OutputOf, type RegimeAnswer } from '@clockwork/shared';
import { CALENDAR_LABELS, type Regime, type RegimeClock } from '@clockwork/shared/rules';
import { AGENT_COPY } from './copy';
import { whoDecides } from './classification';
import { entityName } from './obligations';
import { roleLabels } from './present';

const C = AGENT_COPY.clock;

/** A citation id as its reference; the rule loader guarantees each id is declared. */
const cite = (regime: Regime, id: string) => regime.citations.find((c) => c.id === id)?.ref ?? id;

/** A clock rule in words: "24 hours from the classification decision (DORA Art. 19)". */
export function clockInWords(regime: Regime, clock: RegimeClock): string {
  const { amount, unit, calendar } = clock.duration;
  const [one, many] = C.unit[unit];
  const { anchor: on } = clock;
  const anchor =
    on.event === 'submission'
      ? C.anchor.submission(regime.obligations.find((o) => o.kind === on.of)?.label ?? on.of)
      : C.anchor[on.event];
  return [
    clock.label ? `${clock.label}: ` : '',
    `${String(amount)} ${amount === 1 ? one : many} ${anchor}`,
    calendar ? C.calendar(CALENDAR_LABELS[calendar]) : '',
    clock.due_time_of_day ? C.atTime(clock.due_time_of_day) : '',
    clock.backstop ? C.backstop : '',
    clock.mode === 'soft' ? C.soft : '',
    clock.pausable ? C.pausable : '',
    ` (${cite(regime, clock.citation)})`,
  ].join('');
}

/** A regime as the Regime Library shows it, in words, with what it does for the site's entities. */
export function regimeFacts(
  got: OutputOf<'v2.regimes.get'>,
  regime: Regime,
): Pick<RegimeAnswer, 'regime' | 'here' | 'decision' | 'tests' | 'notices' | 'sources'> {
  const { here } = got;
  const entity = entityName(got);
  return {
    regime: {
      id: regime.id,
      name: regime.name,
      shortName: regime.short_name,
      jurisdiction: regime.jurisdiction,
      version: regime.version,
      inForceFrom: regime.effective_from,
      inForceTo: regime.effective_to,
    },
    here: {
      profile: got.profile,
      appliesTo: here.appliesTo.map(entity),
      upcoming: here.upcoming.map((u) => ({ entity: entity(u.entityId), from: u.effectiveFrom })),
    },
    decision: {
      kind: regime.trigger.decision_kind,
      whoDecides: whoDecides(regime.trigger.decision_kind),
      outcomes: regime.trigger.outcomes.map(({ label, notifiable }) => ({ label, notifiable })),
    },
    tests: (regime.trigger.checklist?.tests ?? []).map((test) => ({
      label: test.label,
      citation: cite(regime, test.citation),
    })),
    notices: regime.obligations.map((o) => ({
      label: o.label,
      counterpart:
        'regulator' in o.counterpart
          ? AGENT_COPY.regulator(regime.short_name)
          : o.counterpart.party,
      owner: ROLE_LABELS[o.owner_role],
      approvals: roleLabels(o.approvals),
      clocks: o.clocks.map((clock) => clockInWords(regime, clock)),
    })),
    sources: regime.citations.map(({ ref, url }) => ({ ref, url })),
  };
}

/**
 * Finds a regime by its id or short name, as a model may say it ("DORA",
 * "eu-dora", "nis 2"); null when none matches.
 */
export function findRegime(regimes: readonly Regime[], ref: string): Regime | null {
  const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const wanted = plain(ref);
  return (
    regimes.find((r) => plain(r.id) === wanted) ??
    regimes.find((r) => plain(r.short_name) === wanted) ??
    null
  );
}
