import type { Entity, Regime } from '@clockwork/shared/rules';
import { applicability, obligationsOf } from '../evaluate';

// Readiness (PRODUCT F1, F1.1 P10): what the profile makes Clockwork do for an
// entity, and what it still lacks to do it. Evaluated with the same
// `applicability` the engine uses, so the editor and the clocks never disagree.

/** A regulator key regimes report to, such as `dora`, with the regimes that use it. */
export interface RegulatorSlot {
  readonly key: string;
  readonly regimeIds: readonly string[];
}

export interface EntityReadiness {
  readonly entityId: string;
  /** Regimes in force for the entity whose clocks Clockwork runs. */
  readonly applies: readonly string[];
  /** Regimes that apply but start no clocks yet: not in force, or not modelled. */
  readonly upcoming: readonly {
    readonly regimeId: string;
    readonly effectiveFrom: string;
    /** Awaiting its rule-making (ADR-41): `effectiveFrom` is the enactment. */
    readonly pending?: boolean;
  }[];
  /** The regulators the applying regimes report to, and whether the entity names each. */
  readonly regulators: readonly (RegulatorSlot & { readonly set: boolean })[];
  /** Keys of the regulators still to name; a notice to them has no addressee. */
  readonly missing: readonly string[];
}

/**
 * The regulators these regimes' obligations report to, each key once, in rule
 * order; with an entity, only the obligations that fall on it (ADR-41).
 */
export function regulatorSlots(regimes: readonly Regime[], entity?: Entity): RegulatorSlot[] {
  const slots = new Map<string, string[]>();
  for (const regime of regimes) {
    const obligations = entity ? obligationsOf(regime, entity) : regime.obligations;
    for (const obligation of obligations) {
      if (!('regulator' in obligation.counterpart)) continue;
      const ids = slots.get(obligation.counterpart.regulator) ?? [];
      if (!ids.includes(regime.id)) ids.push(regime.id);
      slots.set(obligation.counterpart.regulator, ids);
    }
  }
  return [...slots].map(([key, regimeIds]) => ({ key, regimeIds }));
}

/** What the profile makes Clockwork do for one entity at `now`, and what it lacks. */
export function entityReadiness(
  entity: Entity,
  regimes: readonly Regime[],
  now: string,
): EntityReadiness {
  const applying: Regime[] = [];
  const upcoming: { regimeId: string; effectiveFrom: string; pending?: boolean }[] = [];
  for (const regime of regimes) {
    const status = applicability(regime, entity, now);
    if (status === 'in_force') applying.push(regime);
    else if (status !== 'out_of_scope') {
      upcoming.push({
        regimeId: regime.id,
        effectiveFrom: regime.effective_from,
        ...(regime.pending && { pending: true }),
      });
    }
  }
  const regulators = regulatorSlots(applying, entity).map((slot) => ({
    ...slot,
    set: Object.hasOwn(entity.regulators, slot.key),
  }));
  return {
    entityId: entity.id,
    applies: applying.map((regime) => regime.id),
    upcoming,
    regulators,
    missing: regulators.filter((slot) => !slot.set).map((slot) => slot.key),
  };
}
