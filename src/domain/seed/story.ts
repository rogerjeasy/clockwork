import { DEMO_INCIDENT_ROLES, type DemoIncidentRole } from '@clockwork/shared';
import { fromEpochMs, toEpochMs } from '@clockwork/shared/time';
import { z } from 'zod';
import type { HistoryPlan, StoryFact } from './history';

// The Northwind demo's incidents (DESIGN.md §9, F12): the live Journey A
// incident and two past ones, as data in `rules/demo/northwind-incidents.json`.

const text = z.string().min(1);

const factSchema = z.strictObject({
  path: text,
  entityId: text.nullable(),
  value: z.union([z.boolean(), z.number(), text, z.array(text)]),
});

const incidentSchema = z.strictObject({
  role: z.enum(DEMO_INCIDENT_ROLES),
  summary: z.string().min(1).max(200),
  /** Paragraphs of the Jira description; the first says it is demo data. */
  description: z.array(text).min(1),
  serviceIds: z.array(text).min(1),
  /** The catalogue customer named in the incident's Organizations field. */
  organization: text.nullable(),
  facts: z.array(factSchema),
  outcomes: z.record(text, text),
  /** A past incident is resolved once its history is played. */
  resolve: z.boolean(),
  /**
   * How long before the ticket the responder was paged, written into the
   * description as `{pagedAt}` (F13): an earlier sign the awareness review finds.
   */
  pagedBeforeMinutes: z.number().int().min(1).max(120).optional(),
  /** The demo records awareness corrected to that page before its first decision (F13). */
  correctAwareness: z.boolean().optional(),
});

const storySchema = z.strictObject({
  schemaVersion: z.literal(1),
  incidents: z
    .array(incidentSchema)
    .refine(
      (incidents) => DEMO_INCIDENT_ROLES.every((role) => incidents.some((i) => i.role === role)),
      'The story needs the live incident and both past ones',
    ),
});

export interface StoryIncident {
  readonly role: DemoIncidentRole;
  readonly summary: string;
  readonly description: readonly string[];
  readonly serviceIds: readonly string[];
  readonly organization: string | null;
  readonly facts: readonly StoryFact[];
  readonly plan: HistoryPlan;
  readonly resolve: boolean;
  readonly pagedBeforeMinutes?: number | undefined;
  readonly correctAwareness?: boolean | undefined;
}

/** Validates the demo story, failing loudly: a broken story must never reach a judge's site. */
export function loadStory(input: unknown): readonly StoryIncident[] {
  const parsed = storySchema.safeParse(input);
  if (!parsed.success) throw new Error(`Invalid demo story: ${parsed.error.message}`);
  return parsed.data.incidents.map(({ outcomes, ...incident }) => ({
    ...incident,
    plan: { outcomes },
  }));
}

/** The story's incident in a role; the story always has all three. */
export function storyIncident(
  story: readonly StoryIncident[],
  role: DemoIncidentRole,
): StoryIncident {
  const found = story.find((incident) => incident.role === role);
  if (!found) throw new Error(`The demo story has no ${role} incident`);
  return found;
}

const PARAGRAPH = '\n\n';
const hhmm = (iso: string) => iso.slice(11, 16);

/**
 * The incident's Jira description, its responder's note timed against
 * `raisedAt`: the page `pagedBeforeMinutes` earlier, both in UTC.
 */
export function storyDescription(story: StoryIncident, raisedAt: string): string {
  const paged = fromEpochMs(toEpochMs(raisedAt) - (story.pagedBeforeMinutes ?? 0) * 60_000);
  return story.description
    .join(PARAGRAPH)
    .replaceAll('{pagedAt}', hhmm(paged))
    .replaceAll('{raisedAt}', hhmm(raisedAt));
}
