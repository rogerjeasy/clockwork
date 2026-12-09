import {
  DISCLAIMER,
  type BoardObligation,
  type ClassificationAnswer,
  type DraftAnswer,
  type EvidenceAnswer,
  type AgentFactProposal,
  type FactProposalsAnswer,
  type ProposalAnswer,
  type ImpactAnswer,
  type RegimeAnswer,
  type WhatChangedAnswer,
} from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { timeClaims } from '../../domain/drafts/proposals';
import { isDrill } from '../../domain/drill/drill';
import { obligationTitle } from '../../domain/obligations/view';
import { NotFoundError } from '../../platform/errors';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { JiraIssue } from '../../ports/jira';
import type { ViewerPlace } from '../../ports/viewer';
import type { ClassifyService } from '../classify/classifyService';
import type { ClockService } from '../clocks/clockService';
import type { DraftService } from '../drafts/draftService';
import type { ProposalInput } from '../drafts/proposalRules';
import type { EvidenceService } from '../evidence/evidenceService';
import type { ImpactService } from '../impact/impactService';
import type { RegimeLibrary } from '../regimes/regimeLibrary';
import type { WallService } from '../wall/wallService';
import { classificationNextAction, factsSummary, regimeStanding } from './classification';
import { AGENT_COPY } from './copy';
import { evidenceFacts, evidenceNextAction } from './evidence';
import { impactFacts, impactNextAction } from './impact';
import { listObligations, type ObligationLists } from './lists';
import {
  changeFacts,
  changesNextAction,
  draftFacts,
  draftNextAction,
  noticeRef,
  resolveNotice,
} from './notices';
import { ownerOf } from './obligations';
import { boardNaming } from './obligations';
import { createPresenter, rolesAdmittedBy, type Presenter } from './present';
import { findRegime, regimeFacts } from './regime';

export interface AgentServiceDeps {
  readonly clocks: Pick<ClockService, 'getBoard'>;
  readonly wall: WallService;
  readonly classification: Pick<ClassifyService, 'get' | 'proposeFacts'>;
  readonly impact: Pick<ImpactService, 'get'>;
  readonly drafts: Pick<DraftService, 'get' | 'changes' | 'propose'>;
  readonly evidence: Pick<EvidenceService, 'get' | 'verify'>;
  readonly library: Pick<RegimeLibrary, 'get'>;
  /** Read to tell a drill by its evidence (ADR-39). */
  readonly incidents: Pick<IncidentStorePort, 'load'>;
  readonly viewer: ViewerPlace;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
}

/** The incident an answer is about, as the handler read it as the caller. */
export type AgentIssue = Pick<JiraIssue, 'id' | 'key' | 'summary'>;

/** Which notice: its key from an obligation id, or the kind (and regime) of notice. */
export type NoticeTarget =
  | { readonly obligationKey: string }
  | { readonly kind: string; readonly regimeRef?: string | undefined };

/**
 * The Rovo agent's and MCP tools' answers (F8, F9). Each reads the same
 * services as the incident panel and the pages, so the agent can never say
 * what the UI would not, and none of them changes anything.
 */
export interface AgentService extends ObligationLists {
  explainRegime(
    accountId: string,
    regimeRef: string,
    issue: AgentIssue | null,
  ): Promise<RegimeAnswer>;
  classificationStatus(accountId: string, issue: AgentIssue): Promise<ClassificationAnswer>;
  impactSummary(accountId: string, issue: AgentIssue): Promise<ImpactAnswer>;
  whatChanged(
    accountId: string,
    issue: AgentIssue,
    target: NoticeTarget,
  ): Promise<WhatChangedAnswer>;
  draftNotification(
    accountId: string,
    issue: AgentIssue,
    target: NoticeTarget,
  ): Promise<DraftAnswer>;
  evidencePack(accountId: string, issue: AgentIssue): Promise<EvidenceAnswer>;
  /** Records words for one narrative field as a proposal (F5.3); changes nothing else. */
  proposeText(
    accountId: string,
    issue: AgentIssue,
    target: NoticeTarget,
    input: ProposalInput,
  ): Promise<ProposalAnswer>;
  /** Records fact values read in the incident as proposals (ADR-49); changes no fact. */
  proposeFacts(
    accountId: string,
    issue: AgentIssue,
    proposals: readonly AgentFactProposal[],
  ): Promise<FactProposalsAnswer>;
}

const DISCLAIMER_TEXT = `${DISCLAIMER} ${AGENT_COPY.disclaimerSuffix}`;

export function createAgentService(deps: AgentServiceDeps): AgentService {
  const presenter = () => createPresenter(deps.viewer, deps.now());

  /** Whether the incident is a drill: by its chain, never by its label (ADR-39). */
  const drill = async (issue: AgentIssue) => isDrill((await deps.incidents.load(issue.id)).records);

  /** The board and the notice on it a target names. */
  async function notice(accountId: string, issue: AgentIssue, target: NoticeTarget) {
    const board = await deps.clocks.getBoard(issue.key, accountId);
    const found: BoardObligation | undefined =
      'obligationKey' in target
        ? board.obligations.find((o) => o.key === target.obligationKey)
        : resolveNotice(issue.key, board.obligations, target, deps.regimes);
    if (!found) {
      throw new NotFoundError(AGENT_COPY.errors.unknownObligation(issue.key));
    }
    return { board, obligation: found, naming: boardNaming(board) };
  }

  async function standing(p: Presenter, accountId: string, regime: Regime, issue: AgentIssue) {
    const [view, isDrillIncident] = await Promise.all([
      deps.classification.get(issue.key, accountId),
      drill(issue),
    ]);
    const own = view.regimes.find((r) => r.regimeId === regime.id);
    return {
      answer: {
        incident: p.incident({ ...issue, drill: isDrillIncident }),
        standing: own ? regimeStanding(p, view, own) : null,
      },
      // About this regime when it applies to the incident; else what the incident needs next.
      next: classificationNextAction(own ? { ...view, regimes: [own] } : view),
    };
  }

  return {
    ...listObligations(deps, presenter),

    async explainRegime(accountId, regimeRef, issue) {
      const regime = findRegime(deps.regimes, regimeRef);
      if (!regime) {
        const known = deps.regimes.map((r) => `${r.short_name} (${r.id})`).join(', ');
        throw new NotFoundError(AGENT_COPY.errors.unknownRegime(regimeRef, known));
      }
      const [p, got] = await Promise.all([presenter(), deps.library.get(regime.id)]);
      const incident = issue && (await standing(p, accountId, regime, issue));
      const next = incident?.next ?? {
        action: AGENT_COPY.next.checkIncidents(regime.short_name),
        owner: AGENT_COPY.owner.anyOf(
          rolesAdmittedBy((f) => allows('decision.record', f, regime.trigger.decision_kind)),
        ),
        where: AGENT_COPY.where.wall,
      };
      const notes = got.profile ? [] : [AGENT_COPY.notes.noProfile];
      return {
        ...p.base(next, notes, incident?.answer.incident.drill),
        ...regimeFacts(got, regime),
        incident: incident?.answer ?? null,
        disclaimer: DISCLAIMER_TEXT,
      };
    },

    async classificationStatus(accountId, issue) {
      const [p, view, isDrillIncident] = await Promise.all([
        presenter(),
        deps.classification.get(issue.key, accountId),
        drill(issue),
      ]);
      const incident = p.incident({ ...issue, drill: isDrillIncident });
      const notes = view.regimes.length === 0 ? [AGENT_COPY.notes.noProfile] : [];
      return {
        ...p.base(classificationNextAction(view), notes, incident.drill),
        incident,
        regimes: view.regimes.map((regime) => regimeStanding(p, view, regime)),
        facts: factsSummary(view),
        disclaimer: DISCLAIMER_TEXT,
      };
    },

    async impactSummary(accountId, issue) {
      const [p, view, isDrillIncident] = await Promise.all([
        presenter(),
        deps.impact.get(issue.key, accountId),
        drill(issue),
      ]);
      const incident = p.incident({ ...issue, drill: isDrillIncident });
      const notes = view.impact ? [] : [AGENT_COPY.notes.noProfile];
      return {
        ...p.base(impactNextAction(view), notes, incident.drill),
        incident,
        ...impactFacts(p, view),
      };
    },

    async whatChanged(accountId, issue, target) {
      const [p, found] = await Promise.all([presenter(), notice(accountId, issue, target)]);
      const { obligation, naming } = found;
      const changes = await deps.drafts.changes(issue.key, accountId, obligation.key);
      const facts = changeFacts(p, issue.key, changes, obligation);
      const notes = [
        ...(facts.since === null ? [AGENT_COPY.notes.noBaseline] : []),
        ...(facts.currentVersion === null ? [AGENT_COPY.notes.notSaved] : []),
      ];
      const incident = p.incident({ ...issue, drill: found.board.drill !== undefined });
      return {
        ...p.base(
          changesNextAction(p, issue.key, facts, obligation, deps.regimes, naming),
          notes,
          incident.drill,
        ),
        incident,
        ...facts,
      };
    },

    async draftNotification(accountId, issue, target) {
      const [p, found] = await Promise.all([presenter(), notice(accountId, issue, target)]);
      const { obligation, naming } = found;
      // Reads the Drafts tab's view: the service refuses a notice the caller may not draft.
      const view = await deps.drafts.get(issue.key, accountId, obligation.key);
      const selected = view.selected;
      if (!selected) throw new NotFoundError(AGENT_COPY.errors.unknownObligation(issue.key));
      const facts = draftFacts(p, issue.key, view, selected, obligation, naming);
      const notes = [
        ...(facts.saved === null ? [AGENT_COPY.notes.notSaved] : []),
        AGENT_COPY.notes.nothingSaved,
      ];
      const incident = p.incident({ ...issue, drill: found.board.drill !== undefined });
      return {
        ...p.base(
          draftNextAction(p, issue.key, facts, obligation, deps.regimes, naming),
          notes,
          incident.drill,
        ),
        incident,
        ...facts,
      };
    },

    async proposeText(accountId, issue, target, input) {
      const [p, found] = await Promise.all([presenter(), notice(accountId, issue, target)]);
      const { obligation, naming } = found;
      const { proposal, awarenessAt } = await deps.drafts.propose(
        issue.key,
        accountId,
        obligation.key,
        input,
      );
      const view = await deps.drafts.get(issue.key, accountId, obligation.key);
      const field = view.selected?.fields.find((f) => f.id === proposal.fieldId);
      const label = field?.label ?? proposal.fieldId;
      const times = timeClaims(proposal.text, proposal.at, awarenessAt).slice(0, 50);
      const incident = p.incident({ ...issue, drill: found.board.drill !== undefined });
      const title = obligationTitle(obligation);
      const where = AGENT_COPY.where.drafts(issue.key, title);
      return {
        ...p.base(
          {
            action: AGENT_COPY.next.reviewProposal(label, title),
            owner: ownerOf(obligation, naming),
            where,
          },
          [
            AGENT_COPY.notes.proposalOnly,
            ...(times.some((t) => t.beforeAwareness) ? [AGENT_COPY.notes.timeBeforeAwareness] : []),
          ],
          incident.drill,
        ),
        incident,
        obligation: noticeRef(issue.key, obligation),
        field: { id: proposal.fieldId, label },
        proposal: { id: proposal.id, text: proposal.text },
        times: times.map((t) => ({
          at: p.time(t.at),
          quote: t.quote,
          beforeAwareness: t.beforeAwareness,
        })),
        open: where,
      };
    },

    async proposeFacts(accountId, issue, proposals) {
      const { recorded, refused } = await deps.classification.proposeFacts(
        issue.key,
        accountId,
        proposals,
      );
      const next =
        recorded > 0
          ? AGENT_COPY.next.reviewFactProposals(recorded, AGENT_COPY.where.classify(issue.key))
          : AGENT_COPY.next.noFactProposals(refused.length);
      return { recorded, refused: [...refused], next };
    },

    async evidencePack(accountId, issue) {
      const [p, view, check, isDrillIncident] = await Promise.all([
        presenter(),
        deps.evidence.get(issue.key, accountId),
        deps.evidence.verify(issue.key, accountId),
        drill(issue),
      ]);
      const incident = p.incident({ ...issue, drill: isDrillIncident });
      return {
        ...p.base(evidenceNextAction(issue.key, check), [], incident.drill),
        incident,
        ...evidenceFacts(p, issue.key, view, check),
      };
    },
  };
}
