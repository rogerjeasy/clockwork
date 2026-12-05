import { z } from 'zod';
import { isoDateSchema, utcInstantSchema } from '../schemas';
import { countryCodeSchema } from '../rules/common';
import { criticalitySchema, dataCategorySchema } from './catalogue';

// The Incident Context's impact part (ARCHITECTURE.md §8): what an incident
// touches and whom it may oblige us to notify. The Impact tab, F2's checklist
// and the Rovo action `impact_summary` all read this one shape. Objects are
// tolerant and enums closed (docs/standards/api.md).

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);

const serviceSchema = z.object({
  id,
  name: text,
  criticality: criticalitySchema,
  dataCategories: z.array(dataCategorySchema),
  entityIds: z.array(id),
  customerIds: z.array(id),
});

const contractSchema = z.object({
  id,
  noticeHours: z.int().positive(),
  trigger: text,
  channel: text,
  reference: text,
  /**
   * Awareness plus the notice period. A clause applies only if the incident
   * meets its trigger, which a person judges, so this is "if triggered" (D15).
   */
  dueAt: utcInstantSchema,
});

const customerSchema = z.object({
  /** The catalogue id, or `org:<id>` for an organisation the catalogue lacks. */
  key: id,
  name: text,
  country: countryCodeSchema.nullable(),
  orgId: id.nullable(),
  inCatalogue: z.boolean(),
  /** The affected services this customer uses. */
  viaServiceIds: z.array(id),
  /** Named in the incident's Organizations field. */
  namedOnIncident: z.boolean(),
  contracts: z.array(contractSchema),
});

const entityReasonSchema = z.discriminatedUnion('kind', [
  /** No services are recorded, so every entity is evaluated (ADR-12). */
  z.object({ kind: z.literal('all_entities') }),
  z.object({ kind: z.literal('provides'), serviceIds: z.array(id) }),
  z.object({ kind: z.literal('parent_of'), entityIds: z.array(id) }),
]);

const regulatorSchema = z.object({
  regimeId: id,
  regimeShortName: text,
  name: text,
  shortName: text,
  entityIds: z.array(id),
});

/** A regime that applies to an affected entity but starts no clocks yet. */
const upcomingSchema = z.object({
  regimeId: id,
  regimeShortName: text,
  effectiveFrom: isoDateSchema,
  entityIds: z.array(id),
  reason: z.enum(['not_in_force', 'not_modelled']),
  /** Awaiting its rule-making (ADR-41): `effectiveFrom` is the enactment, not a start date. Added after v1 shipped. */
  pending: z.boolean().optional(),
});

/** Something Clockwork could not establish, shown with its next action, never hidden. */
export const impactGapSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('no_services_recorded') }),
  /** A recorded service that is no longer in the catalogue; `name` as recorded. */
  z.object({ kind: z.literal('unknown_service'), serviceId: id, name: text }),
  z.object({ kind: z.literal('unknown_entity'), serviceId: id, entityId: id }),
  z.object({ kind: z.literal('customer_country_unknown'), customerKeys: z.array(id) }),
  z.object({ kind: z.literal('organization_not_in_catalogue'), customerKeys: z.array(id) }),
  z.object({ kind: z.literal('organizations_unreadable') }),
  z.object({ kind: z.literal('regulator_missing'), entityId: id, regimeId: id, regulator: id }),
]);
export type ImpactGap = z.infer<typeof impactGapSchema>;

/** What an incident touches, with the reason for every element. */
export const incidentImpactSchema = z.object({
  /** Who last recorded the affected services, and when; null if nobody has. */
  recorded: z.object({ by: id, at: utcInstantSchema }).nullable(),
  services: z.array(serviceSchema),
  customers: z.array(customerSchema),
  dataCategories: z.array(z.object({ category: dataCategorySchema, serviceIds: z.array(id) })),
  entities: z.array(z.object({ id, name: text, reasons: z.array(entityReasonSchema) })),
  /** Regulators of the regimes in force for the affected entities. */
  regulators: z.array(regulatorSchema),
  upcoming: z.array(upcomingSchema),
  gaps: z.array(impactGapSchema),
  summary: z.object({
    services: z.object({ total: z.int(), critical: z.int() }),
    customers: z.object({
      total: z.int(),
      countries: z.int(),
      euMemberStates: z.int(),
      countryUnknown: z.int(),
    }),
    contracts: z.object({ total: z.int(), firstDueAt: utcInstantSchema.nullable() }),
  }),
});
export type IncidentImpact = z.infer<typeof incidentImpactSchema>;
export type ImpactCustomer = IncidentImpact['customers'][number];
export type ImpactService = IncidentImpact['services'][number];
export type ImpactEntityReason = z.infer<typeof entityReasonSchema>;
