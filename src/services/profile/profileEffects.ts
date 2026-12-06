import type { ObligationEffectView } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { evaluate } from '../../domain/evaluate';
import type { ObligationView } from '../../domain/obligations/view';
import { obligationEffects } from '../../domain/profile/changes';
import type { IncidentStorePort, LoadedIncident } from '../../ports/incidentStore';
import type { IncidentSearchPort, TrackedIncident } from '../../ports/jira';
import { trackedIncidents } from '../incident/trackedIncidents';
import { effectiveAwareness } from '../../domain/awareness/effective';

// What a profile edit does to the incidents the editor can open (F1.1 P7):
// each is evaluated with the profile before and after, with the same pure
// `evaluate()` the panel, the wall and the tick use.

// The wall's reach (ARCHITECTURE.md §16, F4.4 D5): 200 recent incidents and 200 older active ones.
const LIMIT = 200;
const ACTIVE_IDS = 1_000;
const MAX_EFFECTS = 200;

export interface ProfileEffectsDeps {
  /** Acts as the user: Jira leaves out the incidents the editor cannot open. */
  readonly search: IncidentSearchPort;
  readonly incidents: Pick<IncidentStorePort, 'activeSince' | 'loadMany'>;
  readonly regimes: readonly Regime[];
}

export interface ProfileEffects {
  /** At most 200, for the review to list. */
  readonly effects: readonly ObligationEffectView[];
  readonly truncated: boolean;
  /** Whether any effect, listed or not, removes an obligation that has a record. */
  readonly removesRecorded: boolean;
}

/** Whether an obligation carries a record: a decision, a draft or a submission. */
function recorded(obligation: ObligationView, loaded: LoadedIncident): boolean {
  return (
    obligation.decision !== null ||
    loaded.records.submissions.some((s) => s.obligationKey === obligation.key) ||
    loaded.drafts.some((draft) => draft.obligationKey === obligation.key)
  );
}

function title(obligation: ObligationView, profile: EntityProfile): string {
  const entity = profile.entities.find((candidate) => candidate.id === obligation.entityId);
  const base = `${obligation.regime.shortName} · ${obligation.label}`;
  return entity ? `${base} (${entity.name})` : base;
}

function incidentEffects(
  incident: TrackedIncident,
  loaded: LoadedIncident,
  profiles: { readonly before: EntityProfile; readonly after: EntityProfile },
  deps: ProfileEffectsDeps,
  now: string,
): ObligationEffectView[] {
  const run = (profile: EntityProfile) =>
    evaluate({
      profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
        ...loaded.records,
      },
      now,
    }).obligations;
  const before = run(profiles.before);
  const after = run(profiles.after);
  const keys = new Set(before.filter((o) => recorded(o, loaded)).map((o) => o.key));
  return obligationEffects(before, after, keys).map((effect) => {
    const named = effect.kind === 'added' ? profiles.after : profiles.before;
    return {
      issueKey: incident.key,
      summary: incident.summary,
      obligationKey: effect.key,
      title: title(effect.obligation, named),
      kind: effect.kind,
      recorded: effect.kind === 'removed' && effect.recorded,
      from: effect.kind === 'moved' ? effect.from : null,
      to: effect.kind === 'moved' ? effect.to : null,
    };
  });
}

/** The obligations an edit adds, removes or moves on the incidents the editor can open. */
export async function profileEffects(
  deps: ProfileEffectsDeps,
  profiles: { readonly before: EntityProfile; readonly after: EntityProfile },
  now: string,
): Promise<ProfileEffects> {
  const found = await trackedIncidents(deps, { now, recentLimit: LIMIT, activeLimit: ACTIVE_IDS });
  const shown = [...found.recent, ...found.older.slice(0, LIMIT)];
  const loaded = await deps.incidents.loadMany(shown.map((incident) => incident.id));
  const effects = shown.flatMap((incident, index) => {
    const records = loaded[index];
    // A drill, started or only stamped, never warns about or blocks a real edit (ADR-39).
    const drill = incident.drillId !== undefined || records?.records.drill !== undefined;
    return records && !drill ? incidentEffects(incident, records, profiles, deps, now) : [];
  });
  return {
    effects: effects.slice(0, MAX_EFFECTS),
    removesRecorded: effects.some((effect) => effect.recorded),
    truncated:
      found.recentCapped ||
      found.activeCapped ||
      found.older.length > LIMIT ||
      effects.length > MAX_EFFECTS,
  };
}
