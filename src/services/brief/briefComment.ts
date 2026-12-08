import {
  DISCLAIMER,
  OBLIGATION_STATE_LABELS,
  ROLE_LABELS,
  SIGNAL_KIND_LABELS,
} from '@clockwork/shared';
import type { BriefObligation, IncidentBrief } from '../../domain/brief/brief';
import type { CommentBody } from '../../ports/comments';
import { AGENT_COPY } from '../agent/copy';
import { roleLabels } from '../agent/present';
import { DRILL_NOTICE, PANEL_POINTER } from '../escalation/escalationComment';
import { BRIEF_COPY as C } from './copy';

/** The brief's opening sentence: how much is owed, and the first deadline. */
export function briefHeadline(brief: IncidentBrief): string {
  if (brief.open === 0) return C.headline.none(brief.issueKey);
  return brief.firstDue === null
    ? C.headline.undated(brief.issueKey, brief.open)
    : C.headline.due(brief.issueKey, brief.open, brief.firstDue);
}

function obligationLine(o: BriefObligation): string {
  const owner = AGENT_COPY.owner.named(ROLE_LABELS[o.ownerRole], o.ownerName);
  return [
    `${o.regime} · ${o.notice}`,
    o.counterpart,
    ...(o.entity === null ? [] : [o.entity]),
    o.due === null ? C.noDue : C.due(o.due),
    OBLIGATION_STATE_LABELS[o.state],
    C.owner(owner),
  ].join(C.separator);
}

/**
 * The internal comment for one brief (ADR-46), a paragraph per line. A
 * drill says so first and marks every line after, so a reader skimming one
 * line never takes a rehearsal for a real deadline (ADR-39).
 */
export function briefComment(brief: IncidentBrief): CommentBody {
  const { earlierSign: sign, next } = brief;
  const lines = [
    C.title(brief.asOf),
    briefHeadline(brief),
    ...brief.obligations.map(obligationLine),
    ...brief.decisions.map((d) =>
      C.decision(d.regime, d.entities, AGENT_COPY.owner.anyOf(roleLabels(d.deciders))),
    ),
    ...(sign ? [C.earlierSign(SIGNAL_KIND_LABELS[sign.kind], sign.at, sign.awarenessAt)] : []),
    C.next(next.action, next.owner, next.where),
    `${C.people} ${PANEL_POINTER}`,
    DISCLAIMER,
  ];
  const marked = brief.drill ? [DRILL_NOTICE, ...lines.map((line) => `${C.drill}${line}`)] : lines;
  return marked.map((text) => [{ kind: 'text', text }]);
}
