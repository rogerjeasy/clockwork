import { EVIDENCE_COPY, factValueText, ROLE_LABELS, type Role } from '@clockwork/shared';
import { INCIDENT_FACTS, isIncidentFactPath, type Regime } from '@clockwork/shared/rules';
import type { FactEntry } from '../classify/facts';
import type { DraftVersion } from '../drafts/draft';
import { drillScenarioTitle } from '../drill/scenarios';
import type { EvidenceEvent } from './chain';
import type { RecordChange } from './changes';

// The incident's evidence as people read it (F7 V4): one describer for the
// Evidence tab, the evidence pack's PDF and the Confluence record, so the
// three never word an event differently. Instants stay typed, and people stay
// account ids, so each surface writes them in its own zone and with its own names.

const C = EVIDENCE_COPY;

/** One stored event, exactly as hashed, with the change this version reads from it. */
export interface StoredEvent extends EvidenceEvent {
  /** Null for an event type this version does not model (added later), kept but not interpreted. */
  readonly change: RecordChange | null;
}

export type EntryCategory = keyof typeof EVIDENCE_COPY.category;

export type EntryDetail =
  | { readonly kind: 'text'; readonly label: string; readonly text: string }
  | { readonly kind: 'instant'; readonly label: string; readonly at: string }
  | { readonly kind: 'people'; readonly label: string; readonly accountIds: readonly string[] }
  | { readonly kind: 'hash'; readonly label: string; readonly hash: string };

export interface TimelineEntry {
  readonly seq: number;
  readonly at: string;
  readonly type: string;
  readonly category: EntryCategory;
  /** The account that acted; null when Clockwork itself did. */
  readonly actor: string | null;
  readonly title: string;
  readonly details: readonly EntryDetail[];
  readonly hash: string;
  readonly prevHash: string;
}

/** What the describer needs to name things the events refer to by id. */
export interface TimelineContext {
  readonly regimes: readonly Regime[];
  /** An obligation's title ("DORA · Initial notification"), or its key when the incident no longer owes it. */
  readonly obligationTitle: (key: string) => string;
  /** A legal entity's name, or its id when the profile no longer has it. */
  readonly entityName: (id: string) => string;
}

interface Described {
  readonly category: EntryCategory;
  readonly title: string;
  readonly details: readonly (EntryDetail | null)[];
}

const text = (label: string, value: string): EntryDetail => ({ kind: 'text', label, text: value });
const instant = (label: string, at: string): EntryDetail => ({ kind: 'instant', label, at });
const hash = (label: string, value: string): EntryDetail => ({ kind: 'hash', label, hash: value });
const people = (label: string, accountIds: readonly string[]): EntryDetail => ({
  kind: 'people',
  label,
  accountIds,
});
const roles = (list: readonly Role[]) => list.map((role) => ROLE_LABELS[role]).join(', ');
/** A detail shown only when the record holds something to show. */
const optional = (value: string | null | undefined, make: (v: string) => EntryDetail) =>
  value ? make(value) : null;

/** The other notices a pause or resume acted on together, by title. */
function alsoDetail(
  label: string,
  also: readonly { readonly obligationKey: string }[] | undefined,
  title: (key: string) => string,
): EntryDetail | null {
  return also && also.length > 0
    ? text(label, also.map((other) => title(other.obligationKey)).join(', '))
    : null;
}

function factLabel(path: string): string {
  return isIncidentFactPath(path) ? INCIDENT_FACTS[path].label : path;
}

function entryText(path: string, entry: FactEntry): string {
  if (entry.kind === 'unknown') return C.unknownEntry;
  if (entry.kind === 'derived') return C.derived;
  return factValueText(path, entry.value);
}

function fieldCounts(draft: DraftVersion) {
  const counts = { filled: 0, edited: 0, person: 0, missing: 0 };
  for (const field of Object.values(draft.fields)) counts[field.origin] += 1;
  return counts;
}

function decisionEntry(
  change: Extract<RecordChange, { kind: 'decision' }>,
  context: TimelineContext,
): Described {
  const { decision, rationale } = change;
  const regime = context.regimes.find((candidate) => candidate.id === decision.regimeId);
  const outcome =
    regime?.trigger.outcomes.find((candidate) => candidate.id === decision.outcome)?.label ??
    decision.outcome;
  const { basis } = decision;
  return {
    category: 'decision',
    title: C.title.decision(regime?.short_name ?? decision.regimeId, outcome),
    details: [
      text(C.detail.decision, C.decisionKind[decision.kind]),
      optional(decision.occurredAt, (v) => instant(C.detail.occurredAt, v)),
      decision.entityIds.length > 0
        ? text(C.detail.entities, decision.entityIds.map(context.entityName).join(', '))
        : null,
      optional(rationale, (v) => text(C.detail.rationale, v)),
      ...(basis
        ? [
            text(C.detail.ruleVersion, basis.regimeVersion),
            hash(C.detail.factsHash, basis.factsHash),
            text(C.detail.reviewed, basis.reviewed ? C.yes : C.detail.notReviewed),
            text(C.detail.facts, C.factsCount(basis.facts.length)),
          ]
        : []),
    ],
  };
}

function submissionEntry(
  change: Extract<RecordChange, { kind: 'submission' }>,
  context: TimelineContext,
): Described {
  const { submission } = change;
  return {
    category: 'submission',
    title: C.title.submitted(context.obligationTitle(submission.obligationKey)),
    details: [
      instant(C.detail.submittedAt, submission.submittedAt),
      instant(C.detail.recordedAt, submission.recordedAt),
      text(C.detail.channel, C.channel[submission.channel]),
      optional(submission.reference, (v) => text(C.detail.reference, v)),
      ...(submission.draft
        ? [
            text(C.detail.versionFiled, C.version(submission.draft.version)),
            hash(C.detail.contentHash, submission.draft.contentHash),
          ]
        : []),
      ...(submission.unapproved
        ? [
            text(C.detail.withoutApproval, roles(submission.unapproved.roles)),
            text(C.detail.reason, submission.unapproved.reason),
          ]
        : []),
    ],
  };
}

/** Each proposed value with the words it was read from: the quote stays in the evidence (ADR-49). */
function factsProposedEntry(
  change: Extract<RecordChange, { kind: 'fact_proposed' }>,
  context: TimelineContext,
): Described {
  const { proposals } = change;
  const via = [...new Set(proposals.map((p) => C.via[p.via]))].join(', ');
  return {
    category: 'fact',
    title: C.title.factsProposed(proposals.length, via),
    details: [
      ...proposals.map((p) =>
        text(
          C.detail.proposedFact(
            factLabel(p.path),
            p.entityId === null ? null : context.entityName(p.entityId),
          ),
          C.detail.proposedValue(
            factValueText(p.path, p.value),
            p.commentId === null ? C.quoteSource.description : C.quoteSource.comment(p.commentId),
            p.quote,
          ),
        ),
      ),
      text(C.detail.proposal, proposals.map((p) => p.id).join(', ')),
    ],
  };
}

// One case per kind of change; each is a few lines of wording, so the switch
// reads as the catalogue of what the record can say.
function describe(change: RecordChange, context: TimelineContext): Described {
  const title = context.obligationTitle;
  switch (change.kind) {
    case 'decision':
      return decisionEntry(change, context);
    case 'pause':
      return {
        category: 'clock',
        title: C.title.paused(title(change.pause.obligationKey)),
        details: [
          instant(C.detail.pausedAt, change.pause.pausedAt),
          text(C.detail.reason, change.pause.reason),
          change.pause.statement
            ? text(C.detail.statement, C.statement[change.pause.statement])
            : null,
          optional(change.pause.until, (v) => instant(C.detail.until, v)),
          alsoDetail(C.detail.alsoPaused, change.also, title),
        ],
      };
    case 'resume':
      return {
        category: 'clock',
        title: C.title.resumed(title(change.obligationKey)),
        details: [
          instant(C.detail.resumedAt, change.resumedAt),
          alsoDetail(C.detail.alsoResumed, change.also, title),
        ],
      };
    case 'awareness': {
      const { statement } = change;
      return {
        category: 'clock',
        title:
          statement.outcome === 'corrected' ? C.title.awarenessCorrected : C.title.awarenessKept,
        details: [
          instant(C.detail.awarenessAt, statement.at),
          statement.outcome === 'corrected'
            ? instant(C.detail.awarenessWas, statement.previousAt)
            : null,
          text(C.detail.reason, statement.reason),
          statement.signals.length > 0
            ? text(
                C.detail.signsCited,
                statement.signals.map((signal) => `${signal.kind} ${signal.at}`).join('; '),
              )
            : null,
          statement.unavailableSources.length > 0
            ? text(C.detail.sourcesUnavailable, statement.unavailableSources.join(', '))
            : null,
          hash(C.detail.signsHash, statement.signalsHash),
        ],
      };
    }
    case 'extension':
      return {
        category: 'clock',
        title: C.title.extended(title(change.extension.obligationKey)),
        details: [
          instant(C.detail.newDue, change.extension.dueAt),
          text(C.detail.reason, change.extension.reason),
        ],
      };
    case 'manual':
      return {
        category: 'obligation',
        title: C.title.added(change.manual.label),
        details: [
          text(C.detail.counterpart, change.manual.counterpart),
          instant(C.detail.due, change.manual.dueAt),
          change.manual.ownerAccount ? people(C.detail.owner, [change.manual.ownerAccount]) : null,
          optional(change.manual.contractId, (v) => text(C.detail.contract, v)),
        ],
      };
    case 'escalation':
      return {
        category: 'clock',
        title: C.title.escalated(title(change.obligationKey), change.threshold),
        details: [
          instant(C.detail.due, change.dueAt),
          people(C.detail.mentioned, change.mentioned),
        ],
      };
    case 'escalation_unposted':
      return {
        category: 'clock',
        title: C.title.reminderUnposted(change.escalations.length),
        details: [
          text(C.detail.reason, C.detail.reminderUnposted),
          ...change.escalations.map((e) => text(C.detail.reminderFor, title(e.obligationKey))),
        ],
      };
    case 'submission':
      return submissionEntry(change, context);
    case 'impact_services':
      return {
        category: 'fact',
        title: C.title.services(change.services.map((service) => service.name)),
        details: [optional(change.reason, (v) => text(C.detail.reason, v))],
      };
    case 'fact':
      return {
        category: 'fact',
        title: C.title.fact(factLabel(change.fact.path)),
        details: [
          text(C.detail.value, entryText(change.fact.path, change.fact.entry)),
          optional(change.fact.entityId, (v) => text(C.detail.entity, context.entityName(v))),
          optional(change.fact.note, (v) => text(C.detail.note, v)),
          optional(change.fact.proposalId, (v) => text(C.detail.acceptedProposal, v)),
        ],
      };
    case 'fact_proposed':
      return factsProposedEntry(change, context);
    case 'fact_proposal_dismissed':
      return {
        category: 'fact',
        title: C.title.factProposalDismissed,
        details: [text(C.detail.proposal, change.dismissal.proposalId)],
      };
    case 'draft': {
      const { draft } = change;
      const form = `${draft.template.id} ${draft.template.version} · ${draft.template.report}`;
      return {
        category: 'draft',
        title: C.title.saved(title(draft.obligationKey), draft.version),
        details: [
          text(C.detail.form, form),
          text(C.detail.fields, C.fields(fieldCounts(draft))),
          hash(C.detail.contentHash, draft.contentHash),
          optional(draft.accepted?.join(', '), (v) => text(C.detail.accepted, v)),
        ],
      };
    }
    case 'draft_proposed': {
      const { proposal } = change;
      return {
        category: 'draft',
        title: C.title.proposed(
          title(proposal.obligationKey),
          proposal.fieldId,
          C.via[proposal.via],
        ),
        details: [
          text(C.detail.proposedText, proposal.text),
          optional(proposal.basis, (v) => text(C.detail.basis, v)),
          text(C.detail.proposal, proposal.id),
        ],
      };
    }
    case 'draft_proposal_dismissed':
      return {
        category: 'draft',
        title: C.title.proposalDismissed,
        details: [text(C.detail.proposal, change.dismissal.proposalId)],
      };
    case 'draft_exported': {
      const { exported } = change;
      return {
        category: 'export',
        title: C.title.exported(
          title(exported.obligationKey),
          exported.version,
          C.format[exported.format],
        ),
        details: [
          hash(C.detail.contentHash, exported.contentHash),
          text(C.detail.masked, String(exported.masked)),
        ],
      };
    }
    case 'draft_approved': {
      const { approval } = change;
      return {
        category: 'approval',
        title: C.title.approved(
          title(approval.obligationKey),
          approval.version,
          ROLE_LABELS[approval.role],
        ),
        details: [
          hash(C.detail.contentHash, approval.contentHash),
          optional(approval.comment, (v) => text(C.detail.comment, v)),
          optional(approval.fourEyesWaived, () =>
            text(C.detail.fourEyes, C.detail.fourEyesWaivedDemo),
          ),
        ],
      };
    }
    case 'draft_approval_withdrawn': {
      const { withdrawal } = change;
      return {
        category: 'approval',
        title: C.title.withdrawn(
          title(withdrawal.obligationKey),
          withdrawal.version,
          ROLE_LABELS[withdrawal.role],
        ),
        details: [text(C.detail.reason, withdrawal.reason)],
      };
    }
    case 'approval_requested': {
      const { request } = change;
      return {
        category: 'approval',
        title: C.title.requested(title(request.obligationKey), request.version),
        details: [
          text(C.detail.roles, roles(request.roles)),
          people(C.detail.mentioned, request.mentioned),
        ],
      };
    }
    case 'approval_request_unposted':
      return {
        category: 'approval',
        title: C.title.unposted,
        details: [text(C.detail.reason, C.detail.unposted)],
      };
    case 'pack_exported':
      return {
        category: 'export',
        title: C.title.pack,
        details: [text(C.detail.covers, C.covers(change.pack.coversSeq))],
      };
    case 'brief_posted': {
      const { brief } = change;
      return {
        category: 'obligation',
        title: C.title.brief,
        details: [
          text(C.detail.briefFrom, C.briefFrom[brief.source]),
          hash(C.detail.contentHash, brief.contentHash),
          optional(brief.commentId, (v) => text(C.detail.commentId, v)),
        ],
      };
    }
    // A drill changes how the incident's clocks run (ADR-39), so it reads as a clock event.
    case 'drill_started': {
      const { drill } = change;
      const entities = drill.entityIds?.map(context.entityName).join(', ') ?? C.detail.allEntities;
      return {
        category: 'clock',
        title: C.title.drillStarted(drillScenarioTitle(drill.scenario)),
        details: [
          text(C.detail.drillTime, C.drillTime(drill.compression)),
          text(C.detail.drillEntities, entities),
          instant(C.detail.stopsBy, drill.stopsBy),
        ],
      };
    }
    case 'drill_ended':
      return {
        category: 'clock',
        title: C.title.drillEnded,
        details: [
          text(C.detail.reason, C.drillEnd[change.end.reason]),
          instant(C.detail.endedAt, change.end.endedAt),
        ],
      };
    case 'demo_marked':
      return {
        category: 'other',
        title: C.title.demo,
        details: [
          text(C.detail.demoRole, C.demoRole[change.demo.role]),
          people(C.detail.requestedBy, [change.demo.requestedBy]),
          text(C.detail.note, C.detail.demoNote),
        ],
      };
  }
}

/** How one stored event reads in the record. */
export function timelineEntry(event: StoredEvent, context: TimelineContext): TimelineEntry {
  const described: Described = event.change
    ? describe(event.change, context)
    : { category: 'other', title: C.title.unknown(event.type), details: [] };
  return {
    seq: event.seq,
    at: event.at,
    type: event.type,
    category: described.category,
    actor: event.actor === 'system' ? null : event.actor,
    title: described.title,
    details: described.details.filter((detail) => detail !== null),
    hash: event.hash,
    prevHash: event.prevHash,
  };
}
