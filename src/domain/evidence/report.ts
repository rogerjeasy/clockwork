import { EVIDENCE_COPY, factValueText } from '@clockwork/shared';
import { INCIDENT_FACTS, isIncidentFactPath } from '@clockwork/shared/rules';
import { formatDual } from '@clockwork/shared/time';
import type { Decision } from '../obligations/decisions';
import type { Submission } from '../obligations/records';
import { counterpartName, type ObligationView } from '../obligations/view';
import type { ChainVerdict } from './chain';
import {
  timelineEntry,
  type EntryDetail,
  type TimelineContext,
  type TimelineEntry,
} from './timeline';

// The evidence record in words (F7 P2): what the pack's PDF prints and the
// Confluence record shows. Pure, like a notice's export model: the adapters
// only lay it out.

const C = EVIDENCE_COPY;
const R = EVIDENCE_COPY.report;

/** The chain as verification found it. */
export type ChainStatus =
  | { readonly status: 'empty' }
  | { readonly status: 'valid'; readonly events: number; readonly headHash: string }
  | {
      readonly status: 'broken';
      readonly events: number;
      readonly brokenAt: number;
      readonly reason: Extract<ChainVerdict, { valid: false }>['reason'];
    };

export interface ReportInput {
  readonly issue: {
    readonly key: string;
    /** Absent where Jira did not give it. */
    readonly summary?: string | undefined;
    readonly createdAt: string;
  };
  /** The awareness every clock ran from: a person's correction, else the issue's creation. */
  readonly awarenessAt: string;
  /** Every obligation the engine evaluates, those found not required included. */
  readonly obligations: readonly ObligationView[];
  readonly submissions: readonly Submission[];
  /** Every decision recorded, oldest first, with its rationale. */
  readonly decisions: readonly { readonly decision: Decision; readonly rationale: string }[];
  readonly entries: readonly TimelineEntry[];
  readonly chain: ChainStatus;
  readonly generatedAt: string;
  /** The account the record was generated for. */
  readonly generatedBy: string;
  /** The zone times are written in, with UTC beside them. */
  readonly zone: string;
  readonly nameOf: (accountId: string) => string;
  readonly context: TimelineContext;
  /** True for a drill's record (F10): its title says so on every page. */
  readonly drill?: boolean | undefined;
  /** True for an incident the demo seed created (F12): every surface says it is demo data. */
  readonly demo?: boolean;
}

export interface EvidenceReport {
  readonly title: string;
  readonly issueKey: string;
  /** Shown above everything else; set only for demo data (F12, ADR-38). */
  readonly banner: string | null;
  /** When the record was generated, as UTC ISO-8601, for the file's own dates. */
  readonly generatedAt: string;
  readonly meta: readonly (readonly [string, string])[];
  readonly obligations: readonly {
    readonly title: string;
    readonly counterpart: string;
    readonly outcome: string;
  }[];
  readonly decisions: readonly {
    readonly title: string;
    readonly by: string;
    readonly lines: readonly string[];
    readonly facts: readonly string[];
  }[];
  readonly timeline: readonly {
    readonly heading: string;
    readonly title: string;
    readonly lines: readonly string[];
    readonly hash: string;
  }[];
  readonly footer: string;
}

function verification(chain: ChainStatus): string {
  if (chain.status === 'empty') return R.empty;
  return chain.status === 'valid' ? R.valid : R.broken[chain.reason](chain.brokenAt);
}

function outcome(input: ReportInput, obligation: ObligationView, at: (iso: string) => string) {
  const filed = input.submissions.filter((s) => s.obligationKey === obligation.key).at(-1);
  if (filed) return R.submitted(at(filed.submittedAt), C.channel[filed.channel], filed.reference);
  const due = obligation.dueAt === null ? null : at(obligation.dueAt);
  switch (obligation.state) {
    case 'not_required': {
      if (obligation.missedBeforeDowngrade !== null) {
        return R.missed(at(obligation.missedBeforeDowngrade));
      }
      const regime = input.context.regimes.find((r) => r.id === obligation.regime.id);
      const id = obligation.decision?.outcome ?? '';
      return R.notRequired(regime?.trigger.outcomes.find((o) => o.id === id)?.label ?? id);
    }
    case 'needs_decision':
      return R.awaitingDecision(due);
    case 'overdue':
      return due === null ? R.open(null) : R.overdue(due);
    default:
      return R.open(due);
  }
}

function detailText(detail: EntryDetail, input: ReportInput, at: (iso: string) => string) {
  switch (detail.kind) {
    case 'text':
      return R.line(detail.label, detail.text);
    case 'instant':
      return R.line(detail.label, at(detail.at));
    case 'people':
      return R.line(detail.label, detail.accountIds.map(input.nameOf).join(', '));
    case 'hash':
      return R.line(detail.label, detail.hash);
  }
}

function decisionRecord(
  input: ReportInput,
  recorded: ReportInput['decisions'][number],
  at: (iso: string) => string,
) {
  const { decision } = recorded;
  // The decision reads as its timeline entry does; the facts are the record's own.
  const entry = timelineEntry(
    {
      seq: 1,
      issueKey: input.issue.key,
      type: 'decision.recorded',
      payload: {},
      actor: decision.decidedBy,
      at: decision.decidedAt,
      prevHash: '',
      hash: '',
      change: { kind: 'decision', ...recorded },
    },
    input.context,
  );
  return {
    title: entry.title,
    by: R.decidedBy(input.nameOf(decision.decidedBy), at(decision.decidedAt)),
    lines: entry.details.map((detail) => detailText(detail, input, at)),
    facts: (decision.basis?.facts ?? []).map((fact) =>
      R.fact(
        isIncidentFactPath(fact.path) ? INCIDENT_FACTS[fact.path].label : fact.path,
        fact.entityId === null ? null : input.context.entityName(fact.entityId),
        factValueText(fact.path, fact.value, fact.bound),
      ),
    ),
  };
}

/** The evidence record of an incident, written out for a supervisor or an auditor. */
export function evidenceReport(input: ReportInput): EvidenceReport {
  const at = (iso: string) => formatDual(iso, input.zone);
  const { chain } = input;
  const headHash = chain.status === 'valid' ? chain.headHash : null;
  const footer = headHash === null ? verification(chain) : R.footer(headHash);
  return {
    title: input.drill === true ? `DRILL · ${R.title(input.issue.key)}` : R.title(input.issue.key),
    issueKey: input.issue.key,
    banner: input.demo === true ? R.demoBanner : null,
    generatedAt: input.generatedAt,
    meta: [
      [
        R.incident,
        input.issue.summary ? `${input.issue.key} · ${input.issue.summary}` : input.issue.key,
      ],
      [R.awareness, at(input.awarenessAt)],
      [R.generated, R.generatedBy(at(input.generatedAt), input.nameOf(input.generatedBy))],
      [R.events, String(chain.status === 'empty' ? 0 : chain.events)],
      ...(headHash === null ? [] : [[R.head, headHash] as const]),
      [R.verification, verification(chain)],
    ],
    obligations: input.obligations.map((obligation) => ({
      title: input.context.obligationTitle(obligation.key),
      counterpart: counterpartName(obligation),
      outcome: outcome(input, obligation, at),
    })),
    decisions: input.decisions.map((recorded) => decisionRecord(input, recorded, at)),
    timeline: input.entries.map((entry) => ({
      heading: R.heading(
        entry.seq,
        at(entry.at),
        C.category[entry.category],
        entry.actor === null ? C.system : input.nameOf(entry.actor),
      ),
      title: entry.title,
      lines: entry.details.map((detail) => detailText(detail, input, at)),
      hash: entry.hash,
    })),
    footer: input.demo === true ? R.demoFooter(footer) : footer,
  };
}
