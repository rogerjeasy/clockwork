import {
  CLOCKWORK_LABELS,
  ROLE_LABELS,
  roleSchema,
  type AgentIncident,
  type AgentTime,
  type NextAction,
  type Role,
} from '@clockwork/shared';
import { formatDual, isValidZone } from '@clockwork/shared/time';
import type { AccessFacts } from '../../domain/access/policy';
import type { ViewerPort } from '../../ports/viewer';
import { AGENT_COPY } from './copy';

const MAX_NOTES = 20;
const MAX_VALUE = 2000;

/** What every answer is written with: the time, the caller's zone and the site to link to. */
export interface Presenter {
  readonly now: string;
  readonly zone: string;
  /** An instant for people, in the caller's zone and, when it differs, the regulator's. */
  time(iso: string, regulatorZone?: string | null): AgentTime;
  incident(issue: {
    readonly key: string;
    readonly summary?: string | undefined;
    readonly labels?: readonly string[] | undefined;
    readonly drill?: boolean | undefined;
  }): AgentIncident;
  /** The fields every answer carries, with the notes that apply to it. */
  base(
    nextAction: NextAction | null,
    notes: readonly string[],
    drill?: boolean,
  ): {
    generatedAt: AgentTime;
    timeZone: string;
    nextAction: NextAction | null;
    notes: string[];
  };
}

/**
 * Reads the caller's zone and the site address once per answer. Neither is
 * needed for the facts, so an unreadable one is a note, never a failure.
 */
export async function createPresenter(viewer: ViewerPort, now: string): Promise<Presenter> {
  const [zone, site] = await Promise.all([
    viewer.timeZone().catch(() => null),
    viewer.siteUrl().catch(() => null),
  ]);
  const known = zone !== null && isValidZone(zone) ? zone : null;
  const own = [
    ...(known === null ? [AGENT_COPY.notes.zoneUnknown] : []),
    ...(site === null ? [AGENT_COPY.notes.siteUnknown] : []),
  ];
  const userZone = known ?? 'UTC';
  const time = (iso: string, regulatorZone?: string | null): AgentTime => ({
    utc: iso,
    local: formatDual(iso, userZone),
    ...(regulatorZone &&
      regulatorZone !== userZone && { regulator: formatDual(iso, regulatorZone) }),
  });
  return {
    now,
    zone: userZone,
    time,
    incident: (issue) => ({
      key: issue.key,
      summary: issue.summary ?? '',
      drill: issue.drill ?? issue.labels?.includes(CLOCKWORK_LABELS.drill) ?? false,
      url: site === null ? null : `${site}/browse/${issue.key}`,
    }),
    base: (nextAction, notes, drill = false) => ({
      generatedAt: time(now),
      timeZone: userZone,
      nextAction,
      notes: [...(drill ? [AGENT_COPY.notes.drill] : []), ...notes, ...own].slice(0, MAX_NOTES),
    }),
  };
}

/** Role names as every surface writes them. */
export function roleLabels(roles: readonly Role[]): string[] {
  return roles.map((role) => ROLE_LABELS[role]);
}

/**
 * The roles a policy check admits, asked of the one policy the server
 * enforces (src/domain/access/policy.ts), so the agent names exactly who may act.
 */
export function rolesAdmittedBy(check: (facts: AccessFacts) => boolean): string[] {
  return roleLabels(
    roleSchema.options.filter((role) =>
      check({ roles: [role], jiraAdmin: false, canEditIssues: false }),
    ),
  );
}

/**
 * A notice field's value as text: choices by their labels, an instant as the
 * UI writes one (when `instant` is given), long text cut short.
 */
export function valueText(
  value: string | number | boolean | readonly string[] | null,
  choices: readonly { readonly code: string; readonly label: string }[] = [],
  instant?: (iso: string) => string,
): string | null {
  if (value === null || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (instant && typeof value === 'string') return instant(value);
  const label = (code: string) => choices.find((choice) => choice.code === code)?.label ?? code;
  const text = typeof value === 'string' ? label(value) : value.map(label).join(', ');
  if (text === '') return null;
  return text.length > MAX_VALUE
    ? `${text.slice(0, MAX_VALUE)}${AGENT_COPY.notes.truncatedValue}`
    : text;
}

/** Display names by account id; an account without one reads as null. */
export function namesOf(
  people: readonly { readonly accountId: string; readonly displayName: string }[],
): (accountId: string | null) => string | null {
  const names = new Map(people.map((p) => [p.accountId, p.displayName]));
  return (accountId) => (accountId === null ? null : (names.get(accountId) ?? null));
}
