import type { Submission } from '../obligations/records';
import type { ObligationView } from '../obligations/view';
import type { DraftVersion } from './draft';

/** The filed text a notice is compared with: whose it was, which version, when it was sent. */
export interface FiledBaseline {
  readonly obligation: ObligationView;
  readonly version: DraftVersion;
  readonly submittedAt: string;
}

function filedVersion(
  obligation: ObligationView,
  submissions: readonly Submission[],
  drafts: readonly DraftVersion[],
): FiledBaseline | null {
  const filed = submissions.filter((s) => s.obligationKey === obligation.key).at(-1);
  const named = filed?.draft;
  const version =
    named && drafts.find((d) => d.obligationKey === obligation.key && d.version === named.version);
  return filed && version ? { obligation, version, submittedAt: filed.submittedAt } : null;
}

/** The kind of notice whose filing starts this one's clock, as DORA's intermediate report follows the initial. */
function followedKind(target: ObligationView): string | null {
  for (const clock of target.clocks) {
    if (clock.anchor.event === 'submission') return clock.anchor.of;
  }
  return null;
}

/**
 * What "what changed since" compares a notice with (PRODUCT.md F8): its own
 * text as last filed once it has been filed, else the filed text of the
 * notice it follows, such as DORA's initial notification for the intermediate
 * report, which the regulations expect later reports to update. Null when no
 * filing named a saved version, so what was sent is not in Clockwork.
 */
export function filedBaseline(
  target: ObligationView,
  obligations: readonly ObligationView[],
  submissions: readonly Submission[],
  drafts: readonly DraftVersion[],
): FiledBaseline | null {
  const own = filedVersion(target, submissions, drafts);
  const follows = followedKind(target);
  if (own || follows === null) return own;
  const previous = obligations.find(
    (o) => o.regime.id === target.regime.id && o.entityId === target.entityId && o.kind === follows,
  );
  return previous ? filedVersion(previous, submissions, drafts) : null;
}
