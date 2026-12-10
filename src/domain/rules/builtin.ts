import { parseImpactCatalogue, type ImpactCatalogue } from '@clockwork/shared/impact';
import {
  checkTemplate,
  parseEntityProfile,
  parseRegime,
  templateSchema,
  type EntityProfile,
  type Regime,
  type Template,
  type TemplateReport,
} from '@clockwork/shared/rules';
import northwindImpact from '../../../rules/demo/northwind-impact.json';
import northwindIncidents from '../../../rules/demo/northwind-incidents.json';
import northwind from '../../../rules/demo/northwind-profile.json';
import dora from '../../../rules/regimes/eu-dora.json';
import gdpr from '../../../rules/regimes/eu-gdpr.json';
import ukGdpr from '../../../rules/regimes/uk-gdpr.json';
import nis2 from '../../../rules/regimes/eu-nis2.json';
import fcaPra from '../../../rules/regimes/uk-fca-pra.json';
import sec from '../../../rules/regimes/us-sec-8k.json';
// US regimes (ADR-41).
import circia from '../../../rules/regimes/us-circia.json';
import hipaa from '../../../rules/regimes/us-hipaa.json';
import nydfs from '../../../rules/regimes/us-nydfs-500.json';
import nydfsPayment from '../../../rules/regimes/us-nydfs-500-17c.json';
import { INTERNATIONAL_REGIMES, INTERNATIONAL_TEMPLATES } from './builtinInternational';
import doraTemplate from '../../../rules/templates/eu-dora.json';
import gdprTemplate from '../../../rules/templates/eu-gdpr.json';
import ukGdprTemplate from '../../../rules/templates/uk-gdpr.json';
import manualTemplate from '../../../rules/templates/manual.json';
import nis2Template from '../../../rules/templates/eu-nis2.json';
import secTemplate from '../../../rules/templates/us-sec-8k.json';
import { loadStory, type StoryIncident } from '../seed/story';
import hipaaTemplate from '../../../rules/templates/us-hipaa.json';
import nydfsTemplate from '../../../rules/templates/us-nydfs-500.json';
import nydfsPaymentTemplate from '../../../rules/templates/us-nydfs-500-17c.json';

function nameOf(input: unknown, index: number): string {
  if (
    typeof input === 'object' &&
    input !== null &&
    'id' in input &&
    typeof input.id === 'string'
  ) {
    return input.id;
  }
  return `#${String(index)}`;
}

/**
 * Validates regime documents, failing loudly on the first invalid one: a rule
 * that does not validate must never be evaluated (ARCHITECTURE.md §7.2).
 */
export function loadRegimes(inputs: readonly unknown[]): readonly Regime[] {
  return inputs.map((input, index) => {
    const result = parseRegime(input);
    if (!result.success) {
      throw new Error(`Invalid regime "${nameOf(input, index)}": ${result.error.message}`);
    }
    return result.data;
  });
}

/** The regimes shipped with this app version (design D4). */
export const BUILTIN_REGIMES: readonly Regime[] = loadRegimes([
  dora,
  nis2,
  gdpr,
  // UK GDPR, notified to the Information Commission (ADR-53).
  ukGdpr,
  sec,
  fcaPra,
  // US regimes (ADR-41).
  nydfs,
  nydfsPayment,
  hipaa,
  circia,
  ...INTERNATIONAL_REGIMES,
]);

/** Validates notice templates, failing loudly on the first invalid one (F5 D2). */
export function loadTemplates(inputs: readonly unknown[]): readonly Template[] {
  return inputs.map((input) => {
    const parsed = templateSchema.safeParse(input);
    const problems = parsed.success ? checkTemplate(parsed.data) : [parsed.error.message];
    if (!parsed.success || problems.length > 0) {
      const name =
        typeof input === 'object' && input !== null && 'regime' in input
          ? String(input.regime)
          : '?';
      throw new Error(`Invalid template "${name}": ${problems.join(' ')}`);
    }
    return parsed.data;
  });
}

/** The notice templates shipped with this app version. */
export const BUILTIN_TEMPLATES: readonly Template[] = loadTemplates([
  doraTemplate,
  nis2Template,
  gdprTemplate,
  ukGdprTemplate,
  secTemplate,
  // US regimes (ADR-41).
  nydfsTemplate,
  nydfsPaymentTemplate,
  hipaaTemplate,
  ...INTERNATIONAL_TEMPLATES,
  manualTemplate,
]);

/** The template and report that serve an obligation, or null when none does. */
export function templateReportFor(
  templates: readonly Template[],
  regimeId: string,
  obligationKind: string,
): { readonly template: Template; readonly report: TemplateReport } | null {
  const template = templates.find((candidate) => candidate.regime === regimeId);
  const report = template?.reports.find((r) => r.obligation_kinds.includes(obligationKind));
  return template && report ? { template, report } : null;
}

/** Validates an Entity Profile, failing loudly when it is invalid. */
export function loadProfile(input: unknown): EntityProfile {
  const result = parseEntityProfile(input);
  if (!result.success) throw new Error(`Invalid profile: ${result.error.message}`);
  return result.data;
}

/** The Northwind demo profile (DESIGN.md §9, design D7). */
export const DEMO_PROFILE: EntityProfile = loadProfile(northwind);

/** Validates an impact catalogue, failing loudly when it is invalid. */
export function loadCatalogue(input: unknown): ImpactCatalogue {
  const result = parseImpactCatalogue(input);
  if (!result.success) throw new Error(`Invalid impact catalogue: ${result.error.message}`);
  return result.data;
}

/** The Northwind demo catalogue (DESIGN.md §9); the seed links its customers to JSM. */
export const DEMO_CATALOGUE: ImpactCatalogue = loadCatalogue(northwindImpact);

/**
 * How the demo incident is linked (DESIGN.md §9): "Card authorisation failures,
 * EU" touches the gateway and the vault, and Acme Ltd raised it.
 */
export const DEMO_LINKS = {
  serviceIds: ['auth-gateway', 'card-vault'],
  namedCustomerId: 'acme',
} as const;

/** The Northwind demo's incidents (F12): the live Journey A incident and two past ones. */
export const DEMO_STORY: readonly StoryIncident[] = loadStory(northwindIncidents);
