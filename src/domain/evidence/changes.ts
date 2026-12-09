import type { AwarenessStatement } from '../awareness/statement';
import type { BriefPosted } from '../brief/brief';
import type { FactProposal, FactProposalDismissal } from '../classify/factProposals';
import type { EnteredFact } from '../classify/facts';
import type { ApprovalRequest, ApprovalWithdrawal, DraftApproval } from '../drafts/approvals';
import type { DraftExport, DraftVersion } from '../drafts/draft';
import type { ProposalDismissal, TextProposal } from '../drafts/proposals';
import type { DrillEnd, DrillRecord, DrillStart } from '../drill/drill';
import type { Decision } from '../obligations/decisions';
import type {
  Extension,
  IncidentRecords,
  ManualObligation,
  Pause,
  Submission,
} from '../obligations/records';

// Forge SQL has no transactions, so each legal action is stored as exactly one
// evidence event whose payload is the change itself (ADR-20). The incident's
// records are then a fold over its events: writing a record and its evidence
// can never half-succeed, and the record cannot drift from the evidence.

/** One recorded fact, each a legal action with its own evidence event. */
export type RecordChange =
  | { readonly kind: 'decision'; readonly decision: Decision; readonly rationale: string }
  | {
      readonly kind: 'pause';
      readonly pause: Pause;
      /** The regime's other notices paused with it, in one legal act (164.412, ADR-41). */
      readonly also?: readonly Pause[] | undefined;
    }
  | {
      readonly kind: 'resume';
      readonly pauseId: string;
      readonly obligationKey: string;
      readonly resumedAt: string;
      readonly also?:
        readonly { readonly pauseId: string; readonly obligationKey: string }[] | undefined;
    }
  | { readonly kind: 'extension'; readonly extension: Extension }
  | { readonly kind: 'manual'; readonly manual: ManualObligation }
  | { readonly kind: 'submission'; readonly submission: Submission }
  | {
      /** An owner was chased: evidence of diligence, not a change to any record. */
      readonly kind: 'escalation';
      readonly obligationKey: string;
      readonly threshold: number;
      /** The clock window the threshold was measured on. */
      readonly clockId: string;
      readonly startedAt: string;
      readonly dueAt: string;
      /** The extension in force, which starts a fresh window; null for the computed deadline. */
      readonly extensionId: string | null;
      /** Accounts @mentioned in the internal comment. */
      readonly mentioned: readonly string[];
    }
  | {
      /**
       * Jira refused the comment that carried these escalations, so nobody was
       * chased (ADR-50). The escalations stay recorded, so a later tick never
       * chases them twice; this says they did not reach anyone.
       */
      readonly kind: 'escalation_unposted';
      readonly escalations: readonly {
        readonly obligationKey: string;
        readonly threshold: number;
      }[];
    }
  | {
      /**
       * The full set of services the incident affects, as a person recorded it
       * (ADR-25): a fact captured, with each name as it was then. It feeds the
       * Impact tab, not the engine.
       */
      readonly kind: 'impact_services';
      readonly services: readonly { readonly id: string; readonly name: string }[];
      /** Asked for when a service is removed. */
      readonly reason: string | null;
      readonly by: string;
      readonly at: string;
    }
  | {
      /**
       * A fact entered for the classification checklist (F2 D9): evidence of
       * what was known and who said so. It feeds the Classify tab, not the engine.
       */
      readonly kind: 'fact';
      readonly fact: EnteredFact;
    }
  | {
      /**
       * Fact values an agent proposed from the incident's own words (ADR-49):
       * evidence, never a fact, until a person records one naming it.
       */
      readonly kind: 'fact_proposed';
      readonly proposals: readonly FactProposal[];
    }
  | {
      /** A fact proposal a person turned down (ADR-49). */
      readonly kind: 'fact_proposal_dismissed';
      readonly dismissal: FactProposalDismissal;
    }
  | {
      /** A saved version of a notice (F5 D4). It feeds the Drafts tab, not the engine. */
      readonly kind: 'draft';
      readonly draft: DraftVersion;
    }
  | {
      /** Words an agent proposed for a narrative field (F5.3): evidence, never a value. */
      readonly kind: 'draft_proposed';
      readonly proposal: TextProposal;
    }
  | {
      /** A proposal a person turned down (F5.3). */
      readonly kind: 'draft_proposal_dismissed';
      readonly dismissal: ProposalDismissal;
    }
  | {
      /** A saved version left Clockwork as a file (F5.2 E2): who took which text, and when. */
      readonly kind: 'draft_exported';
      readonly exported: DraftExport;
    }
  | {
      /** A saved version was approved in a role (F6 A1): bound to its content hash. */
      readonly kind: 'draft_approved';
      readonly approval: DraftApproval;
    }
  | {
      /** The approver took an approval back, with a reason, before filing (F6.2 R1). */
      readonly kind: 'draft_approval_withdrawn';
      readonly withdrawal: ApprovalWithdrawal;
    }
  | {
      /** Approval was asked for in an internal comment (F6.2 R2): evidence, not a record. */
      readonly kind: 'approval_requested';
      readonly request: ApprovalRequest;
    }
  | {
      /** Jira refused the request's comment, so nobody was asked (F6.2 R4). */
      readonly kind: 'approval_request_unposted';
      readonly requestId: string;
      readonly at: string;
    }
  | {
      /** The incident's evidence left Clockwork as a pack (F7 P4): who took the record, and when. */
      readonly kind: 'pack_exported';
      readonly pack: EvidencePackExport;
    }
  | {
      /**
       * The incident is a drill (F10, ADR-39): its first event, saying how its
       * time runs and which legal entities it exercises.
       */
      readonly kind: 'drill_started';
      readonly drill: DrillStart;
    }
  | {
      /** The drill ended: its virtual time stands still from then on. */
      readonly kind: 'drill_ended';
      readonly end: DrillEnd;
    }
  | {
      /**
       * Awareness recorded by a person (F13, ADR-44): corrected to a stated
       * time or kept with a reason, bound to the signs they were shown. Every
       * clock anchored on awareness runs from the latest one.
       */
      readonly kind: 'awareness';
      readonly statement: AwarenessStatement;
    }
  | {
      /**
       * The regulatory brief was posted as an internal comment (ADR-46): what
       * the team was told, by its content hash, never a change to any record.
       */
      readonly kind: 'brief_posted';
      readonly brief: BriefPosted;
    }
  | {
      /**
       * The first event of an incident the demo seed created (F12, ADR-38): its
       * whole record is demo data, in the chain itself, so taking a Jira label
       * off can never make a fictional incident read as a real one.
       */
      readonly kind: 'demo_marked';
      readonly demo: DemoMark;
    };

/** Which demo incident this is, and who asked for the demo (F12). */
export interface DemoMark {
  readonly story: 'northwind';
  readonly role: 'live' | 'history_major' | 'history_minor';
  /** The Jira admin who loaded the demo. */
  readonly requestedBy: string;
  readonly at: string;
}

/** An evidence pack taken out of Clockwork (F7 P4), recorded once the pack is built. */
export interface EvidencePackExport {
  readonly id: string;
  /** The last event the pack holds: it covers events 1 to this one, not its own export. */
  readonly coversSeq: number;
  readonly by: string;
  readonly at: string;
}

/** The evidence event type of each kind of change. */
export const EVENT_TYPE = {
  decision: 'decision.recorded',
  pause: 'clock.paused',
  resume: 'clock.resumed',
  extension: 'clock.extended',
  manual: 'obligation.added',
  escalation: 'clock.escalated',
  escalation_unposted: 'clock.escalation_unposted',
  submission: 'obligation.submitted',
  impact_services: 'impact.services_set',
  fact: 'fact.recorded',
  fact_proposed: 'fact.proposed',
  fact_proposal_dismissed: 'fact.proposal_dismissed',
  draft: 'draft.saved',
  draft_proposed: 'draft.proposed',
  draft_proposal_dismissed: 'draft.proposal_dismissed',
  draft_exported: 'draft.exported',
  draft_approved: 'draft.approved',
  draft_approval_withdrawn: 'draft.approval_withdrawn',
  approval_requested: 'approval.requested',
  approval_request_unposted: 'approval.request_unposted',
  pack_exported: 'evidence.pack_exported',
  drill_started: 'drill.started',
  drill_ended: 'drill.ended',
  demo_marked: 'demo.marked',
  awareness: 'awareness.stated',
  brief_posted: 'brief.posted',
} as const satisfies Record<RecordChange['kind'], string>;

/** Rebuilds an incident's records from its changes, oldest first. */
export function foldChanges(changes: readonly RecordChange[]): IncidentRecords {
  const decisions: Decision[] = [];
  const pauses: Pause[] = [];
  const extensions: Extension[] = [];
  const manualObligations: ManualObligation[] = [];
  const submissions: Submission[] = [];
  let drill: DrillRecord | null = null;
  let awareness: AwarenessStatement | null = null;
  for (const change of changes) {
    switch (change.kind) {
      case 'decision':
        decisions.push(change.decision);
        break;
      case 'pause':
        pauses.push(change.pause, ...(change.also ?? []));
        break;
      case 'resume':
        for (const { pauseId } of [change, ...(change.also ?? [])]) {
          const index = pauses.findIndex((pause) => pause.id === pauseId);
          const paused = pauses[index];
          // Only the first resume counts: a repeated one cannot move a recorded pause.
          if (paused?.resumedAt === null) {
            pauses[index] = { ...paused, resumedAt: change.resumedAt };
          }
        }
        break;
      case 'extension':
        extensions.push(change.extension);
        break;
      case 'manual':
        manualObligations.push(change.manual);
        break;
      case 'submission':
        submissions.push(change.submission);
        break;
      case 'escalation':
      case 'escalation_unposted':
      case 'impact_services':
      case 'fact':
      case 'fact_proposed':
      case 'fact_proposal_dismissed':
      case 'draft':
      case 'draft_proposed':
      case 'draft_proposal_dismissed':
      case 'draft_exported':
      case 'draft_approved':
      case 'draft_approval_withdrawn':
      case 'approval_requested':
      case 'approval_request_unposted':
      case 'pack_exported':
      case 'demo_marked':
      case 'brief_posted':
        break;
      case 'awareness':
        // The latest statement governs: a person may correct their own correction.
        awareness = change.statement;
        break;
      case 'drill_started':
        // Only the first start counts: a drill's timeline never moves once recorded.
        drill ??= { start: change.drill, end: null };
        break;
      case 'drill_ended':
        // Only the first end counts, and only for the drill this incident runs.
        if (drill?.start.id === change.end.drillId && drill.end === null) {
          drill = { start: drill.start, end: change.end };
        }
        break;
    }
  }
  return {
    // A drill exercises the entities it was started for; a real incident every one (ADR-12).
    entityIds: drill?.start.entityIds ?? null,
    decisions,
    submissions,
    pauses,
    extensions,
    manualObligations,
    ...(drill === null ? {} : { drill }),
    ...(awareness === null ? {} : { awareness }),
  };
}
