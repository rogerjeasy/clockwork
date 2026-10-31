import { z } from 'zod';
import { countryCodeSchema, duplicates, slugSchema } from '../rules/common';

// The impact catalogue (ADR-24): what Jira does not hold about an
// installation's services, customers and contracts. JSM organisations stay the
// identity of customers; a customer links to one by its id.

/** Kinds of data a service holds, each tied to the rule that cares about it. */
export const DATA_CATEGORIES = [
  'personal',
  'special_category',
  'health',
  'cardholder',
  'financial_account',
  'authentication',
] as const;
export const dataCategorySchema = z.enum(DATA_CATEGORIES);
export type DataCategory = z.infer<typeof dataCategorySchema>;

/** `critical` supports a critical or important function (DORA Art. 3(22)). */
export const CRITICALITIES = ['critical', 'standard'] as const;
export const criticalitySchema = z.enum(CRITICALITIES);
export type Criticality = z.infer<typeof criticalitySchema>;

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(200);
// Generous: these are wording copied from a contract, not identifiers.
const clauseText = z.string().trim().min(1).max(500);

/** A service as the catalogue holds it. */
export const serviceSchema = z.strictObject({
  id,
  name,
  criticality: criticalitySchema,
  dataCategories: z.array(dataCategorySchema).max(DATA_CATEGORIES.length),
  /** The legal entities that provide the service; checked against the profile at use. */
  entityIds: z.array(slugSchema).max(50),
  customerIds: z.array(id).max(5000),
  description: z.string().trim().min(1).max(1000).optional(),
});

/** A customer as the catalogue holds it. */
export const customerSchema = z.strictObject({
  id,
  name,
  country: countryCodeSchema.nullable(),
  /** The JSM organisation this customer is, when there is one. */
  orgId: z.string().regex(/^\d+$/).max(32).nullable(),
});

/** A contract's notice clause as the catalogue holds it. */
export const contractSchema = z.strictObject({
  id,
  customerId: id,
  /** Hours from awareness within which the clause asks for a notice. */
  noticeHours: z
    .int()
    .min(1)
    .max(24 * 365),
  /** The clause's own wording of what triggers it. */
  trigger: clauseText,
  channel: clauseText,
  /** Where the clause is, such as `MSA §12.3`. */
  reference: z.string().trim().min(1).max(200),
});

/** A validated impact catalogue. */
export const impactCatalogueSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    services: z.array(serviceSchema).max(2000),
    customers: z.array(customerSchema).max(5000),
    contracts: z.array(contractSchema).max(5000),
  })
  .superRefine((catalogue, ctx) => {
    const issue = (message: string) => {
      ctx.addIssue({ code: 'custom', message });
    };
    for (const dup of duplicates(catalogue.services.map((service) => service.id)))
      issue(`Duplicate service "${dup}"`);
    for (const dup of duplicates(catalogue.customers.map((customer) => customer.id)))
      issue(`Duplicate customer "${dup}"`);
    for (const dup of duplicates(catalogue.contracts.map((contract) => contract.id)))
      issue(`Duplicate contract "${dup}"`);
    const orgIds = catalogue.customers.flatMap((customer) =>
      customer.orgId === null ? [] : [customer.orgId],
    );
    for (const dup of duplicates(orgIds))
      issue(`Two customers are linked to JSM organisation ${dup}`);
    const customers = new Set(catalogue.customers.map((customer) => customer.id));
    for (const service of catalogue.services) {
      for (const customerId of service.customerIds) {
        if (!customers.has(customerId))
          issue(`Service "${service.id}" names unknown customer "${customerId}"`);
      }
    }
    for (const contract of catalogue.contracts) {
      if (!customers.has(contract.customerId))
        issue(`Contract "${contract.id}" names unknown customer "${contract.customerId}"`);
    }
  });

export type ImpactCatalogue = z.output<typeof impactCatalogueSchema>;
export type ImpactCatalogueInput = z.input<typeof impactCatalogueSchema>;
export type CatalogueService = ImpactCatalogue['services'][number];
export type CatalogueCustomer = ImpactCatalogue['customers'][number];
export type CatalogueContract = ImpactCatalogue['contracts'][number];

/** Validates an unknown value as an impact catalogue. */
export function parseImpactCatalogue(input: unknown): z.ZodSafeParseResult<ImpactCatalogue> {
  return impactCatalogueSchema.safeParse(input);
}

/** A catalogue with nothing in it: what a site has before it describes itself. */
export const EMPTY_CATALOGUE: ImpactCatalogue = {
  schemaVersion: 1,
  services: [],
  customers: [],
  contracts: [],
};
