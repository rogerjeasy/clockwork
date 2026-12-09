// The words of the regulatory brief (ADR-46): the one catalogue for the comment
// the agent and automation rules post. Facts and times come from the brief;
// these say what they are. No incident text ever reaches them.

const plural = (n: number) => `${String(n)} regulatory notification${n === 1 ? '' : 's'}`;

export const BRIEF_COPY = {
  title: (asOf: string) => `Clockwork regulatory brief, as of ${asOf}`,
  headline: {
    none: (issueKey: string) => `${issueKey} owes no open regulatory notification now.`,
    due: (issueKey: string, open: number, firstDue: string) =>
      `${issueKey} owes ${plural(open)}; first due ${firstDue}.`,
    undated: (issueKey: string, open: number) =>
      `${issueKey} owes ${plural(open)}; none has a due time yet.`,
  },
  due: (at: string) => `due ${at}`,
  noDue: 'no due time yet',
  owner: (who: string) => `Owner: ${who}`,
  separator: ' · ',
  decision: (regime: string, entities: readonly string[], deciders: string) =>
    `Decision needed: ${regime}${entities.length > 0 ? ` for ${entities.join(', ')}` : ''}. Decided by the ${deciders}.`,
  earlierSign: (kind: string, at: string, awarenessAt: string) =>
    `Earlier sign: ${kind} at ${at}, before the awareness the clocks count from, ${awarenessAt}. A person reviews it in the Clocks tab.`,
  next: (action: string, owner: string, where: string | null) =>
    `Next: ${action} — ${owner}${where === null ? '' : ` (${where})`}`,
  people: 'A person takes every legal action: this brief changed no clock, decision or notice.',
  drill: 'DRILL · ',
  mayNotComment:
    'You cannot comment on this incident, so Clockwork will not post the brief for you.',
  /** What the agent is told when nothing new was posted. */
  unchanged: (issueKey: string) =>
    `Nothing posted: the brief on ${issueKey} would say the same as the last one.`,
} as const;
