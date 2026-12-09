import type { ClassifyView } from '@clockwork/shared';
import {
  INCIDENT_FACTS,
  isIncidentFactPath,
  type IncidentFactDefinition,
  type IncidentFactPath,
} from '@clockwork/shared/rules';
import { formatDual } from '@clockwork/shared/time';
import { CLASSIFY_COPY } from '../../copy';

const C = CLASSIFY_COPY;

type Fact = ClassifyView['facts'][number];

/** A fact this version knows; the view's paths are plain text so newer facts never break it. */
export type KnownFact = Fact & { readonly path: IncidentFactPath };
export interface KnownFactKey {
  readonly path: IncidentFactPath;
  readonly entityId: string | null;
}

/** The facts this version can show; any it does not know are skipped. */
export function knownFacts(facts: readonly Fact[]): KnownFact[] {
  return facts.flatMap((fact): KnownFact[] => {
    const { path } = fact;
    return isIncidentFactPath(path) ? [{ ...fact, path }] : [];
  });
}

/** The fact keys this version can ask for; any it does not know are skipped. */
export function knownKeys(
  keys: readonly { path: string; entityId: string | null }[],
): KnownFactKey[] {
  return keys.flatMap(({ path, entityId }): KnownFactKey[] =>
    isIncidentFactPath(path) ? [{ path, entityId }] : [],
  );
}

/** A fact's definition: label, help, type, unit and choices. */
export function definitionOf(path: IncidentFactPath): IncidentFactDefinition {
  return INCIDENT_FACTS[path];
}

function number(value: number, unit: IncidentFactDefinition['unit'], locale: string): string {
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  return unit ? C.units[unit](text) : text;
}

function choiceLabel(definition: IncidentFactDefinition, id: string): string {
  return definition.options?.find((option) => option.id === id)?.label ?? id;
}

/** A fact's value in words: "Yes", "3 h", "at least 5", "Media, Complaints", "Unknown". */
export function formatValue(
  path: IncidentFactPath,
  value: Fact['value'],
  bound: Fact['bound'],
  locale: string,
): string {
  if (value === null) return C.unknown;
  const definition = definitionOf(path);
  if (typeof value === 'boolean') return value ? C.yes : C.no;
  if (typeof value === 'number') {
    const text = number(value, definition.unit, locale);
    return bound === 'at_least' ? C.atLeast(text) : text;
  }
  if (typeof value === 'string') return choiceLabel(definition, value);
  return value.length === 0 ? C.no : value.map((id) => choiceLabel(definition, id)).join(', ');
}

/** Where a fact's value came from, in words. */
export function sourceText(fact: Fact, view: ClassifyView, zone: string): string {
  const name = (accountId: string) =>
    view.people.find((person) => person.accountId === accountId)?.displayName ?? accountId;
  switch (fact.source.kind) {
    case 'derived':
      return C.source[fact.source.from];
    case 'entered':
      return fact.source.proposal
        ? C.source.fromProposal(
            name(fact.source.by),
            formatDual(fact.source.at, zone),
            name(fact.source.proposal.by),
          )
        : C.source.entered(name(fact.source.by), formatDual(fact.source.at, zone));
    case 'unknown':
      return fact.source.forced
        ? C.source.forcedUnknown(
            name(fact.source.forced.by),
            formatDual(fact.source.forced.at, zone),
          )
        : C.source.unknown;
  }
}

/** The key that tells one fact from another: its path, and its entity if it has one. */
export function factKey(fact: { path: string; entityId: string | null }): string {
  return `${fact.entityId ?? ''}|${fact.path}`;
}

type Regime = ClassifyView['regimes'][number];

/** An outcome's label, such as "Major ICT-related incident". */
export function outcomeLabel(regime: Regime, id: string | null): string {
  return regime.outcomes.find((outcome) => outcome.id === id)?.label ?? id ?? '';
}

/** The checklist's verdict in assessment language, never decision language (F2 D12). */
export function verdictText(regime: Regime, assessment: Regime['assessments'][number]): string {
  switch (assessment.verdict) {
    case 'met':
    case 'not_met':
      return C.verdict[assessment.verdict](outcomeLabel(regime, assessment.suggestedOutcome));
    default:
      return C.verdict[assessment.verdict];
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A number typed in the reader's own format, or null when it is not one.
 * "150,000" is 150 000 in English and "2,5" is 2.5 in German; anything
 * ambiguous ("1,23" in English) is refused rather than guessed, because a
 * misread count can hide a threshold.
 */
export function parseNumber(text: string, locale: string): number | null {
  const parts = new Intl.NumberFormat(locale).formatToParts(1_234_567.5);
  const group = parts.find((part) => part.type === 'group')?.value ?? ',';
  const decimal = parts.find((part) => part.type === 'decimal')?.value ?? '.';
  // Spaces of every kind group digits in some locales; they never carry meaning.
  const compact = text.trim().replace(/[\s\u00a0\u202f]/g, '');
  const g = escape(group.replace(/[\s\u00a0\u202f]/g, ''));
  const d = escape(decimal);
  const grouped = g === '' ? null : new RegExp(`^\\d{1,3}(${g}\\d{3})+(${d}\\d+)?$`);
  const plain = new RegExp(`^\\d+(${d}\\d+)?$`);
  if (!plain.test(compact) && !(grouped?.test(compact) ?? false)) return null;
  const normal = (g === '' ? compact : compact.split(group).join('')).replace(decimal, '.');
  const value = Number(normal);
  return Number.isFinite(value) ? value : null;
}
