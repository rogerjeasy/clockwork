import { z } from 'zod';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema } from './mutations';
import { peopleSchema } from './settings';
import { setupViewSchema } from '../v2/settings';

// The Northwind demo on the admin page (F12, ADR-38): a job on the `seed`
// queue, run one step per delivery, whose progress the page polls.

const id = z.string().min(1).max(200);

/**
 * The issue property stamped, in the create call itself, on every incident the
 * demo seed creates (ADR-38). A label anyone can add; the seed recognises its
 * issues by this stamp, read as the app, and by the ids it noted.
 */
export const DEMO_PROPERTY = 'clockwork.demo';

/** What loading the demo does, in order. Each step is safe to run again. */
export const SEED_STEPS = [
  'profile',
  'catalogue',
  'organizations',
  'roles',
  'live',
  'history',
  'record',
] as const;
export type SeedStepId = (typeof SEED_STEPS)[number];

/** What removing the demo does, in order. */
export const REMOVE_STEPS = ['issues', 'records', 'organizations', 'catalogue', 'roles'] as const;
export type RemoveStepId = (typeof REMOVE_STEPS)[number];

export const SEED_STEP_STATUSES = [
  'pending',
  'running',
  'done',
  /** Nothing to do: already so, or not possible on this site and not needed. */
  'skipped',
  /** Done in part, or left for a person: the note says what. */
  'attention',
  'failed',
] as const;
export type SeedStepStatus = (typeof SEED_STEP_STATUSES)[number];

/** Why a step ended as it did; the page words each one. */
export const SEED_NOTES = [
  'own_profile',
  'own_catalogue',
  'no_service_desk',
  'not_permitted',
  'already_mapped',
  'no_admin_role',
  'reused',
  'not_resolved',
  'not_connected',
  'left_in_jira',
  'in_use',
  'edited',
  'required_field',
  'failed',
] as const;
export type SeedNote = (typeof SEED_NOTES)[number];

/** A site's own data the demo would mix with, so it does not load there (ADR-38). */
export const SEED_OWN_DATA = ['profile', 'catalogue'] as const;
export type SeedOwnData = (typeof SEED_OWN_DATA)[number];

/**
 * Why the demo does not load on a site with its own data: the server's refusal
 * and the Setup page's notice before anyone presses anything say the same.
 */
export const SEED_OWN_DATA_MESSAGES = {
  profile:
    'This site already has its own entity profile, so the demo would mix with real data. Use the demo on a site of its own.',
  catalogue:
    'This site already describes its own services and customers, so the demo would mix with real data. Use the demo on a site of its own.',
} as const satisfies Record<SeedOwnData, string>;

export const seedStepSchema = z.object({
  id: z.enum([...SEED_STEPS, ...REMOVE_STEPS]),
  status: z.enum(SEED_STEP_STATUSES),
  note: z.enum(SEED_NOTES).nullable(),
  /** How many things the step made or removed (organisations, incidents), when it counts. */
  count: z.int().nonnegative().nullable(),
  /** What Jira said when the step failed on something a person must fix, such as a required field. */
  detail: z.string().max(500).nullable(),
});
export type SeedStep = z.infer<typeof seedStepSchema>;

export const DEMO_INCIDENT_ROLES = ['live', 'history_major', 'history_minor'] as const;
export type DemoIncidentRole = (typeof DEMO_INCIDENT_ROLES)[number];

export const seedViewSchema = z.object({
  generatedAt: utcInstantSchema,
  /**
   * `none`: never loaded; `queued`/`running`: a job is under way; `stalled`: a
   * job stopped answering and may be resumed; `done`/`attention`: loaded,
   * with or without something for a person to do; `failed`: a step failed and
   * the job stopped; `removing`/`removed`: the demo is being or was taken away.
   */
  status: z.enum([
    'none',
    'queued',
    'running',
    'stalled',
    'done',
    'attention',
    'failed',
    'removing',
    'removed',
  ]),
  operation: z.enum(['seed', 'remove']).nullable(),
  requestedBy: id.nullable(),
  requestedAt: utcInstantSchema.nullable(),
  finishedAt: utcInstantSchema.nullable(),
  project: z.object({ key: id, name: id }).nullable(),
  steps: z.array(seedStepSchema).max(20),
  incidents: z
    .array(
      z.object({
        role: z.enum(DEMO_INCIDENT_ROLES),
        key: id,
        id,
        /** Still in Jira; false once removing the demo deleted it. */
        present: z.boolean(),
      }),
    )
    .max(10),
  people: peopleSchema,
  /**
   * Present when the site has its own entity profile or services and
   * customers, so loading the demo would be refused (ADR-38). Added after v1
   * shipped.
   */
  ownData: z.enum(SEED_OWN_DATA).optional(),
});
export type SeedView = z.infer<typeof seedViewSchema>;

export const getSeed = defineContract({
  version: 'v1',
  area: 'seed',
  action: 'get',
  input: z.strictObject({}),
  output: seedViewSchema,
});

/** A Jira project key, as Jira allows it for a new project. */
export const projectKeySchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Use 2 to 10 capital letters or digits, starting with a letter.');

/**
 * Loads the Northwind demo into the incident project named, as a job. The key
 * makes a retried start answer with the job it started.
 */
export const startSeed = defineContract({
  version: 'v1',
  area: 'seed',
  action: 'start',
  input: z.strictObject({ projectKey: projectKeySchema, idempotencyKey: idempotencyKeySchema }),
  output: seedViewSchema,
});

/** Removes what the demo created that Clockwork may remove, as a job. */
export const removeSeed = defineContract({
  version: 'v1',
  area: 'seed',
  action: 'remove',
  input: z.strictObject({ idempotencyKey: idempotencyKeySchema }),
  output: seedViewSchema,
});

/**
 * Creates a Jira Service Management project from the IT service management
 * template, which brings the Incident work type (F12). The caller becomes its lead.
 */
export const createIncidentProject = defineContract({
  version: 'v1',
  area: 'setup',
  action: 'createIncidentProject',
  input: z.strictObject({
    name: z.string().trim().min(2).max(80),
    key: projectKeySchema,
    idempotencyKey: idempotencyKeySchema,
  }),
  output: setupViewSchema,
});
