import type { Entity, EntityProfile } from '@clockwork/shared/rules';
import { canonicalJson } from '../evidence/chain';
import type { ObligationView } from '../obligations/view';

// What a profile edit changes (F1.1 P7): in the profile, for the review and the
// history, and in the obligations of open incidents, so an edit never moves or
// drops a deadline without the editor seeing it first.

/** One change between two versions of the profile, as the review and the history list it. */
export type ProfileChange =
  | { readonly kind: 'profile_named'; readonly name: string }
  | { readonly kind: 'entity_added'; readonly entityId: string; readonly name: string }
  | { readonly kind: 'entity_removed'; readonly entityId: string; readonly name: string }
  | {
      readonly kind: 'entity_changed';
      readonly entityId: string;
      readonly name: string;
      readonly fields: readonly EntityField[];
    }
  | { readonly kind: 'closures_changed' };

/** The entity fields a change can name, in the order the editor shows them. */
export const ENTITY_FIELDS = [
  'name',
  'country',
  'zone',
  'calendar',
  'sectorTags',
  'jurisdictions',
  'regulators',
  'parentId',
  'annualTurnoverEur',
  'lei',
  'reportingCurrency',
  'contacts',
] as const satisfies readonly (keyof Entity)[];
export type EntityField = (typeof ENTITY_FIELDS)[number];

// Tags and jurisdictions are sets: reordering them changes nothing.
function comparable(entity: Entity, field: EntityField): string {
  const value = entity[field];
  return canonicalJson(Array.isArray(value) ? value.toSorted() : (value ?? null));
}

/** What changed from `before` (null for a first profile) to `after`, profile first, then by entity. */
export function profileChanges(
  before: EntityProfile | null,
  after: EntityProfile,
): ProfileChange[] {
  const changes: ProfileChange[] = [];
  if (before?.name !== after.name) changes.push({ kind: 'profile_named', name: after.name });
  const earlier = new Map((before?.entities ?? []).map((entity) => [entity.id, entity]));
  for (const entity of after.entities) {
    const old = earlier.get(entity.id);
    if (!old) {
      changes.push({ kind: 'entity_added', entityId: entity.id, name: entity.name });
      continue;
    }
    const fields = ENTITY_FIELDS.filter((f) => comparable(old, f) !== comparable(entity, f));
    if (fields.length > 0) {
      changes.push({ kind: 'entity_changed', entityId: entity.id, name: entity.name, fields });
    }
  }
  const kept = new Set(after.entities.map((entity) => entity.id));
  for (const entity of before?.entities ?? []) {
    if (!kept.has(entity.id)) {
      changes.push({ kind: 'entity_removed', entityId: entity.id, name: entity.name });
    }
  }
  if (before && canonicalJson(before.closures) !== canonicalJson(after.closures)) {
    changes.push({ kind: 'closures_changed' });
  }
  return changes;
}

/** What a profile edit does to one incident's obligations. */
export type ObligationEffect = { readonly key: string; readonly obligation: ObligationView } & (
  | { readonly kind: 'added' }
  /** `recorded`: it has a decision, draft or submission, whose evidence stays on the incident. */
  | { readonly kind: 'removed'; readonly recorded: boolean }
  | { readonly kind: 'moved'; readonly from: string | null; readonly to: string | null }
);

/**
 * Compares an incident's obligations evaluated with the profile before and
 * after an edit: those it adds, those it removes and those whose deadline moves.
 * `recorded` holds the keys of obligations that already carry a record.
 */
export function obligationEffects(
  before: readonly ObligationView[],
  after: readonly ObligationView[],
  recorded: ReadonlySet<string>,
): ObligationEffect[] {
  const next = new Map(after.map((obligation) => [obligation.key, obligation]));
  const effects: ObligationEffect[] = [];
  for (const old of before) {
    const now = next.get(old.key);
    if (!now) {
      effects.push({
        kind: 'removed',
        key: old.key,
        obligation: old,
        recorded: recorded.has(old.key),
      });
    } else if (now.dueAt !== old.dueAt) {
      effects.push({
        kind: 'moved',
        key: old.key,
        obligation: now,
        from: old.dueAt,
        to: now.dueAt,
      });
    }
  }
  const earlier = new Set(before.map((obligation) => obligation.key));
  for (const obligation of after) {
    if (!earlier.has(obligation.key))
      effects.push({ kind: 'added', key: obligation.key, obligation });
  }
  return effects;
}
