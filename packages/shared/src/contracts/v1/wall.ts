import { z } from 'zod';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { boardObligationSchema } from './board';
import { drillMarkSchema } from './drills';

// The Clock Board across incidents (DESIGN.md S9, S10; F4.4 design): what the
// project page and the global page's Obligations wall read. Tolerant objects,
// closed enums (docs/standards/api.md).

const shortText = z.string().min(1).max(500);
const id = z.string().min(1).max(200);

/**
 * What the wall shows of an obligation: picked from the board's, so the two
 * cannot drift. The derivation stays on the incident's own board.
 */
export const wallObligationSchema = boardObligationSchema.pick({
  key: true,
  entityId: true,
  regime: true,
  kind: true,
  label: true,
  counterpart: true,
  ownerRole: true,
  ownerAccount: true,
  awaitingDecision: true,
  decision: true,
  state: true,
  timing: true,
  startedAt: true,
  dueAt: true,
  mode: true,
  // Who must approve the notice and how far its approval has come (F6.2 R6).
  approvals: true,
  approval: true,
});
export type WallObligation = z.infer<typeof wallObligationSchema>;

export const wallIncidentSchema = z.object({
  issueKey: issueKeySchema,
  summary: z.string().max(1000),
  project: z.object({ key: id, name: shortText }),
  awarenessAt: utcInstantSchema,
  /**
   * The latest decision per regime and set of legal entities, negative outcomes
   * included ("NIS2: Not a significant incident"), oldest first.
   */
  decisions: z
    .array(
      z.object({
        regimeId: id,
        regimeShortName: shortText,
        outcomeLabel: shortText,
        entityIds: z.array(id).max(50),
        decidedAt: utcInstantSchema,
      }),
    )
    .max(100),
  /**
   * Open obligations only: submitted, amended and not required ones stay on the
   * board, as does a deadline missed before a downgrade, which nobody can act on.
   */
  obligations: z.array(wallObligationSchema).max(300),
  /**
   * Present for a drill (F10, ADR-39): its obligations run on this timeline, and
   * the wall leaves it out of its views unless the Drills filter is on.
   */
  drill: drillMarkSchema.optional(),
});
export type WallIncident = z.infer<typeof wallIncidentSchema>;

/**
 * What Clockwork can check about its own setup today (F4.4 D10). The contract
 * carries items as text, so items added later (roles, fields) are not a new
 * version; a reader shows the items it knows and skips the rest.
 */
export const READINESS_ITEMS = ['profile', 'issue_types', 'catalogue'] as const;
export type ReadinessItem = (typeof READINESS_ITEMS)[number];

export const wallViewSchema = z.object({
  generatedAt: utcInstantSchema,
  /** The project page's project; null on the global page, which spans every project. */
  project: z.object({ key: id, name: shortText }).nullable(),
  profile: z.enum(['ready', 'missing']),
  /** The profile's legal entities, to tell apart an obligation owed by each. */
  entities: z.array(z.object({ id, name: shortText })).max(50),
  /**
   * The most incidents one read covers of each kind (F4.4 D5): this many created
   * in the last 90 days, and this many older ones with recent activity.
   */
  limit: z.int().positive(),
  /** True when more incidents qualified than one read covers; the newest were kept. */
  truncated: z.boolean(),
  incidents: z.array(wallIncidentSchema).max(500),
  /** Names for owners and deciders; hidden accounts are left out. */
  people: z.array(z.object({ accountId: id, displayName: shortText })).max(500),
  /** Sources that were unavailable; the page still shows everything else. */
  degraded: z.array(z.enum(['people'])),
  readiness: z.array(z.object({ item: z.string().min(1).max(64), ok: z.boolean() })).max(20),
});
export type WallView = z.infer<typeof wallViewSchema>;

/** The Obligations wall or the project page's board, by the module the caller opened. */
export const getWall = defineContract({
  version: 'v1',
  area: 'wall',
  action: 'get',
  input: z.strictObject({}),
  output: wallViewSchema,
});
