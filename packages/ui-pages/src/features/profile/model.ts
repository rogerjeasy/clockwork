import type { EntityReadinessView, ProfileView } from '@clockwork/shared';
import { list } from '../../copy/plural';
import {
  calendarForCountry,
  type CalendarId,
  type Entity,
  type EntityProfile,
} from '@clockwork/shared/rules';
import {
  reportingDraftOf,
  reportingFrom,
  reportingProblems,
  type ReportingDraft,
  type ReportingProblems,
} from './reporting';

// The Entity profile page's pure parts (F1.1 P6): one entity edited at a time
// into the next version of the profile, which the server then reviews.

/** A regulator as the form edits it. */
export interface RegulatorDraft {
  readonly name: string;
  readonly shortName: string;
  readonly zone: string;
}

/** An entity as the form edits it: free text until it is reviewed. */
export interface EntityDraft extends ReportingDraft {
  readonly name: string;
  readonly country: string;
  readonly zone: string;
  readonly calendar: CalendarId | '';
  readonly sectorTags: readonly string[];
  readonly jurisdictions: readonly string[];
  readonly parentId: string;
  readonly turnover: string;
  readonly regulators: Readonly<Record<string, RegulatorDraft>>;
}

export type DraftField = 'name' | 'country' | 'zone' | 'calendar' | 'turnover';
export type DraftProblems = Partial<Record<DraftField, 'required' | 'invalid'>> &
  ReportingProblems & {
    readonly regulators?: Readonly<Record<string, 'required' | 'short_too_long'>>;
  };

/** The form's starting point: the entity as stored, or a blank one in the viewer's zone. */
export function draftOf(entity: Entity | null, zone: string): EntityDraft {
  return {
    name: entity?.name ?? '',
    country: entity?.country ?? '',
    zone: entity?.zone ?? zone,
    calendar: entity?.calendar ?? '',
    sectorTags: entity?.sectorTags ?? [],
    jurisdictions: entity?.jurisdictions ?? [],
    parentId: entity?.parentId ?? '',
    turnover: entity?.annualTurnoverEur === undefined ? '' : String(entity.annualTurnoverEur),
    regulators: entity?.regulators ?? {},
    ...reportingDraftOf(entity),
  };
}

/**
 * The draft in another country. Its calendar follows the country while it is
 * unset or still the old country's; one picked by hand stays (ADR-47).
 */
export function withCountry(draft: EntityDraft, country: string): EntityDraft {
  const follows = draft.calendar === '' || draft.calendar === calendarForCountry(draft.country);
  return follows
    ? { ...draft, country, calendar: calendarForCountry(country) }
    : { ...draft, country };
}

/** What stops the draft from being reviewed, by field. Empty when it can be. */
export function problemsOf(draft: EntityDraft): DraftProblems {
  const problems: Partial<Record<DraftField, 'required' | 'invalid'>> & ReportingProblems =
    reportingProblems(draft);
  if (draft.name.trim() === '') problems.name = 'required';
  if (draft.country === '') problems.country = 'required';
  if (draft.zone === '') problems.zone = 'required';
  if (draft.calendar === '') problems.calendar = 'required';
  const turnover = draft.turnover.trim();
  if (turnover !== '' && !(Number(turnover) > 0)) problems.turnover = 'invalid';
  const regulators: Record<string, 'required' | 'short_too_long'> = {};
  for (const [key, regulator] of Object.entries(draft.regulators)) {
    if (
      regulator.name.trim() === '' ||
      regulator.shortName.trim() === '' ||
      regulator.zone === ''
    ) {
      regulators[key] = 'required';
    } else if (regulator.shortName.trim().length > 16) {
      regulators[key] = 'short_too_long';
    }
  }
  return Object.keys(regulators).length > 0 ? { ...problems, regulators } : problems;
}

export const hasProblems = (problems: DraftProblems) => Object.keys(problems).length > 0;

/** The entity a reviewed draft describes; only call it once `problemsOf` is empty. */
export function entityFrom(draft: EntityDraft, id: string): Entity {
  const turnover = draft.turnover.trim();
  return {
    id,
    name: draft.name.trim(),
    country: draft.country,
    zone: draft.zone,
    calendar: draft.calendar === '' ? 'weekends' : draft.calendar,
    sectorTags: [...draft.sectorTags],
    jurisdictions: [...draft.jurisdictions],
    regulators: Object.fromEntries(
      Object.entries(draft.regulators).map(([key, r]) => [
        key,
        { name: r.name.trim(), shortName: r.shortName.trim(), zone: r.zone },
      ]),
    ),
    ...(draft.parentId !== '' && { parentId: draft.parentId }),
    ...(turnover !== '' && { annualTurnoverEur: Number(turnover) }),
    ...reportingFrom(draft),
  };
}

/** The profile with this entity added or replaced; a first profile takes `name`. */
export function withEntity(
  profile: EntityProfile | null,
  entity: Entity,
  name: string,
): EntityProfile {
  if (profile === null) return { schemaVersion: 1, name, entities: [entity], closures: [] };
  const exists = profile.entities.some((e) => e.id === entity.id);
  return {
    ...profile,
    entities: exists
      ? profile.entities.map((e) => (e.id === entity.id ? entity : e))
      : [...profile.entities, entity],
  };
}

/** The profile without this entity. */
export function withoutEntity(profile: EntityProfile, entityId: string): EntityProfile {
  return { ...profile, entities: profile.entities.filter((e) => e.id !== entityId) };
}

/** The entities that name this one as their group parent: it cannot go while they do. */
export function childrenOf(profile: EntityProfile, entityId: string): Entity[] {
  return profile.entities.filter((e) => e.parentId === entityId);
}

/**
 * The regulators the form asks for: those the regimes that apply need, as the
 * saved profile and the last review say, then any the entity already names.
 * An entity being added has no id until it is reviewed, so its readiness is
 * the one for an entity the saved profile does not have.
 */
export function slotsFor(
  entityId: string | null,
  saved: readonly string[],
  readiness: readonly (readonly EntityReadinessView[])[],
  draft: EntityDraft,
): { key: string; regimeIds: readonly string[] }[] {
  const mine = (r: EntityReadinessView) =>
    entityId === null ? !saved.includes(r.entityId) : r.entityId === entityId;
  const slots = new Map<string, readonly string[]>();
  for (const list of readiness) {
    for (const slot of list.find(mine)?.regulators ?? []) slots.set(slot.key, slot.regimeIds);
  }
  for (const key of Object.keys(draft.regulators)) if (!slots.has(key)) slots.set(key, []);
  return [...slots].map(([key, regimeIds]) => ({ key, regimeIds }));
}

/** Short names for regime ids, joined for a sentence; an id the view lacks reads as itself. */
export function regimeNames(view: Pick<ProfileView, 'regimes'>, ids: readonly string[]): string {
  return list(ids.map((id) => view.regimes.find((r) => r.id === id)?.shortName ?? id));
}
