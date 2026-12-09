import { isEuMemberState, type IncidentImpact } from '@clockwork/shared/impact';
import {
  INCIDENT_FACTS,
  isIncidentFactPath,
  type Entity,
  type EntityProfile,
  type FactPath,
  type IncidentFactPath,
} from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import { canonicalJson, type Hasher } from '../evidence/chain';
import { entityFacts } from '../rules/predicate';
import type { FactInputs } from './assess';

export type FactValue = boolean | number | string | readonly string[];

/** What a person entered (F2 D19): a value, "unknown" over a derived value, or back to derived. */
export type FactEntry =
  | { readonly kind: 'value'; readonly value: FactValue }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'derived' };

/** A fact as recorded in the evidence log (`fact.recorded`). */
export interface EnteredFact {
  readonly path: IncidentFactPath;
  /** The legal entity for an entity-scoped fact; null for an incident fact (F2 D15). */
  readonly entityId: string | null;
  readonly entry: FactEntry;
  readonly note: string | null;
  readonly by: string;
  readonly at: string;
  /** The agent's proposal the person accepted with this entry (ADR-49). */
  readonly proposalId?: string | undefined;
}

export interface FactKey {
  readonly path: IncidentFactPath;
  readonly entityId: string | null;
}

export type FactSource =
  | { readonly kind: 'derived'; readonly from: 'incident' | 'impact' | 'profile' }
  | {
      readonly kind: 'entered';
      readonly by: string;
      readonly at: string;
      readonly note: string | null;
      /** True when a derived value existed and this replaced it. */
      readonly overrides: boolean;
    }
  | {
      readonly kind: 'unknown';
      readonly forced: { readonly by: string; readonly at: string } | null;
    };

export interface ResolvedFact extends FactKey {
  readonly value: FactValue | null;
  /** `at_least`: a derived count that can only grow (F2 D17). */
  readonly bound: 'exact' | 'at_least';
  readonly source: FactSource;
}

interface Derived {
  readonly value: FactValue;
  readonly bound: 'exact' | 'at_least';
  readonly from: 'incident' | 'impact' | 'profile';
}

export interface ResolveFactsInput {
  readonly awarenessAt: string;
  /** When the incident was resolved; duration stops there and is then exact. */
  readonly resolvedAt: string | null;
  readonly now: string;
  readonly impact: IncidentImpact | null;
  readonly profile: EntityProfile;
  readonly entered: readonly EnteredFact[];
  /** The facts the applicable checklists read, in the order they are shown. */
  readonly needed: readonly FactKey[];
}

const keyOf = (key: { readonly path: string; readonly entityId: string | null }) =>
  `${key.entityId ?? ''}|${key.path}`;
// Duration so far is computed from awareness, so it moves every minute; the
// hash binds to the awareness instant instead (F2 D16).
const TIME_DERIVED: ReadonlySet<FactPath> = new Set<FactPath>(['incident.durationHours']);

/** Whether a resolved fact's value moves with the clock: derived from awareness, not entered. */
export function movesWithClock(fact: Pick<ResolvedFact, 'path' | 'source'>): boolean {
  return fact.source.kind === 'derived' && TIME_DERIVED.has(fact.path);
}
const HOUR_MS = 3_600_000;

function deriveIncident(input: ResolveFactsInput, path: IncidentFactPath): Derived | null {
  const categories = new Set(input.impact?.dataCategories.map((data) => data.category) ?? []);
  switch (path) {
    case 'incident.durationHours': {
      // Until resolution it can only grow: a lower bound (F2 D8). Values stay
      // unrounded so a threshold is never crossed or missed by rounding.
      const end = input.resolvedAt ?? input.now;
      const hours = Math.max((toEpochMs(end) - toEpochMs(input.awarenessAt)) / HOUR_MS, 0);
      return { value: hours, bound: input.resolvedAt ? 'exact' : 'at_least', from: 'incident' };
    }
    case 'incident.personalDataAffected':
      // Only a yes can be read from the catalogue; a no would be a guess.
      return categories.has('personal') ||
        categories.has('special_category') ||
        categories.has('health')
        ? { value: true, bound: 'exact', from: 'impact' }
        : null;
    case 'incident.specialCategoryData':
      return categories.has('special_category') || categories.has('health')
        ? { value: true, bound: 'exact', from: 'impact' }
        : null;
    default:
      return null;
  }
}

function deriveEntity(
  input: ResolveFactsInput,
  path: IncidentFactPath,
  entityId: string,
  entered: (key: FactKey) => EnteredFact | undefined,
): Derived | null {
  const services = (input.impact?.services ?? []).filter((s) => s.entityIds.includes(entityId));
  const serviceIds = new Set(services.map((service) => service.id));
  const customers = (input.impact?.customers ?? []).filter((customer) =>
    customer.viaServiceIds.some((id) => serviceIds.has(id)),
  );
  // Counts read from the catalogue are what Clockwork can see: at least this many.
  const atLeast = (count: number): Derived | null =>
    count > 0 ? { value: count, bound: 'at_least', from: 'impact' } : null;
  switch (path) {
    case 'incident.criticalServicesAffected':
      return services.some((service) => service.criticality === 'critical')
        ? { value: true, bound: 'exact', from: 'impact' }
        : null;
    case 'incident.clientsAffected':
      return atLeast(customers.length);
    case 'incident.memberStatesAffected':
      return atLeast(
        new Set(
          customers.flatMap((c) => (c.country && isEuMemberState(c.country) ? [c.country] : [])),
        ).size,
      );
    case 'incident.directFinancialLossPercentOfTurnover': {
      const turnover = input.profile.entities.find((e) => e.id === entityId)?.annualTurnoverEur;
      const loss = entered({ path: 'incident.directFinancialLossEur', entityId })?.entry;
      if (turnover === undefined || loss?.kind !== 'value' || typeof loss.value !== 'number')
        return null;
      return {
        value: (loss.value / turnover) * 100,
        bound: 'exact',
        from: 'profile',
      };
    }
    default:
      return null;
  }
}

/**
 * The facts the checklists need (F2 §8.2): derived from the incident and its
 * impact where Clockwork can know them, overridden by what people entered,
 * otherwise unknown. Pure; the latest entry for a fact wins.
 */
export function resolveFacts(input: ResolveFactsInput): ResolvedFact[] {
  const latest = new Map<string, EnteredFact>();
  for (const fact of input.entered) latest.set(keyOf(fact), fact);
  const enteredFor = (key: FactKey) => latest.get(keyOf(key));
  return input.needed.map((key) => {
    const derived =
      key.entityId === null
        ? deriveIncident(input, key.path)
        : deriveEntity(input, key.path, key.entityId, enteredFor);
    const entry = enteredFor(key);
    const fromDerived = (): ResolvedFact =>
      derived
        ? {
            ...key,
            value: derived.value,
            bound: derived.bound,
            source: { kind: 'derived', from: derived.from },
          }
        : { ...key, value: null, bound: 'exact', source: { kind: 'unknown', forced: null } };
    if (!entry || entry.entry.kind === 'derived') return fromDerived();
    if (entry.entry.kind === 'unknown') {
      return {
        ...key,
        value: null,
        bound: 'exact',
        source: { kind: 'unknown', forced: { by: entry.by, at: entry.at } },
      };
    }
    return {
      ...key,
      value: entry.entry.value,
      bound: 'exact',
      source: {
        kind: 'entered',
        by: entry.by,
        at: entry.at,
        note: entry.note,
        overrides: derived !== null,
      },
    };
  });
}

/**
 * The hash a decision binds to (F2 D16): every fact a person reviewed with
 * its source, with time-derived values replaced by the awareness instant they
 * count from, so time passing never changes it.
 */
export function factsHash(
  facts: readonly (Omit<ResolvedFact, 'path'> & { readonly path: string })[],
  awarenessAt: string,
  sha256: Hasher,
): string {
  const reviewed = facts
    .map((fact) =>
      fact.source.kind === 'derived' && TIME_DERIVED.has(fact.path as FactPath)
        ? { ...fact, value: { countedFrom: awarenessAt } }
        : fact,
    )
    .toSorted((a, b) => keyOf(a).localeCompare(keyOf(b)));
  return sha256(canonicalJson({ awarenessAt, facts: reviewed }));
}

/** What one entity's assessment reads: its own facts and the incident's (F2 D15). */
export function inputsFor(entity: Entity, facts: readonly ResolvedFact[]): FactInputs {
  const values: Record<string, FactValue> = {};
  const lowerBounds = new Set<FactPath>();
  for (const fact of facts) {
    if (fact.entityId !== null && fact.entityId !== entity.id) continue;
    if (fact.value === null) continue;
    values[fact.path] = fact.value;
    if (fact.bound === 'at_least') lowerBounds.add(fact.path);
  }
  return { entity: entityFacts(entity), facts: values, lowerBounds };
}

/** Whether a fact is about one legal entity, so entries for it must name the entity. */
export function isEntityScoped(path: FactPath): boolean {
  return isIncidentFactPath(path) && INCIDENT_FACTS[path].scope === 'entity';
}
