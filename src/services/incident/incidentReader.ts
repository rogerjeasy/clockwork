import { EMPTY_CATALOGUE, type IncidentImpact } from '@clockwork/shared/impact';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { classify, type Classification } from '../../domain/classify/classification';
import type { FactProposal, FactProposalDismissal } from '../../domain/classify/factProposals';
import type { EnteredFact } from '../../domain/classify/facts';
import type {
  ApprovalRequestRecord,
  ApprovalWithdrawal,
  DraftApproval,
} from '../../domain/drafts/approvals';
import type { DraftVersion } from '../../domain/drafts/draft';
import type { ProposalDismissal, TextProposal } from '../../domain/drafts/proposals';
import { incidentNow } from '../../domain/drill/drill';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import {
  resolveImpact,
  type AffectedServicesRecord,
  type OrganizationsOnIncident,
} from '../../domain/impact/resolve';
import type { AccessPort, ProjectAccess } from '../../ports/access';
import type { ImpactCataloguePort, StoredCatalogue } from '../../ports/impactCatalogue';
import type { ChainHead, IncidentRecords, IncidentStorePort } from '../../ports/incidentStore';
import type { JiraIssue, JiraPort } from '../../ports/jira';
import type { OrganizationsPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface IncidentReaderDeps {
  readonly jira: JiraPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly catalogue: ImpactCataloguePort;
  readonly organizations: OrganizationsPort;
  readonly access: AccessPort;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly sha256: Hasher;
}

/** Everything the Impact and Classify views of one incident are built from. */
export interface IncidentSnapshot {
  readonly issue: JiraIssue;
  readonly head: ChainHead | null;
  readonly now: string;
  readonly profile: EntityProfile | null;
  readonly records: IncidentRecords;
  readonly affected: AffectedServicesRecord | null;
  readonly facts: readonly EnteredFact[];
  readonly drafts: readonly DraftVersion[];
  readonly approvals: readonly DraftApproval[];
  readonly withdrawals: readonly ApprovalWithdrawal[];
  readonly requests: readonly ApprovalRequestRecord[];
  readonly proposals: readonly TextProposal[];
  readonly dismissals: readonly ProposalDismissal[];
  readonly factProposals: readonly FactProposal[];
  readonly factDismissals: readonly FactProposalDismissal[];
  readonly access: ProjectAccess;
  readonly stored: StoredCatalogue | null;
  readonly organizations: OrganizationsOnIncident;
  /** True for an incident the demo seed made (F12, ADR-38). */
  readonly demo?: boolean;
}

export interface IncidentReader {
  /** Reads the incident as the caller; Jira refuses one they cannot browse. */
  read(issueKey: string, accountId: string): Promise<IncidentSnapshot>;
  /** What the incident touches; null without an entity profile. */
  impactOf(snapshot: IncidentSnapshot): IncidentImpact | null;
  /** The checklist assessment (F2); empty without an entity profile. */
  classificationOf(snapshot: IncidentSnapshot): Classification;
}

/** One way to read an incident for the Impact, Classify and Drafts tabs, so they never disagree. */
export function createIncidentReader(deps: IncidentReaderDeps): IncidentReader {
  return {
    async read(issueKey, accountId) {
      // Reading the issue as the user is also the view check: Jira hides what they cannot browse.
      const issue = await deps.jira.getIssue(issueKey);
      const [profile, loaded, access, stored, organizations] = await Promise.all([
        deps.profiles.get(),
        deps.incidents.load(issue.id),
        deps.access.forProject({ accountId, projectKey: issue.projectKey }),
        deps.catalogue.get(),
        // The services path works without it; the gap says it could not be read.
        deps.organizations.onIssue(issue.key).then(
          (found): OrganizationsOnIncident => ({ status: 'read', organizations: found }),
          (): OrganizationsOnIncident => ({ status: 'unavailable' }),
        ),
      ]);
      return {
        issue,
        head: loaded.head,
        // A drill's incident runs on its virtual timeline; a real one on real time (ADR-39).
        now: incidentNow(loaded.records, deps.now()),
        profile,
        records: loaded.records,
        affected: loaded.affected,
        facts: loaded.facts,
        drafts: loaded.drafts,
        approvals: loaded.approvals,
        withdrawals: loaded.withdrawals,
        requests: loaded.requests,
        proposals: loaded.proposals,
        dismissals: loaded.dismissals,
        factProposals: loaded.factProposals,
        factDismissals: loaded.factDismissals,
        access,
        stored,
        organizations,
        demo: loaded.demo === true,
      };
    },

    classificationOf(snapshot) {
      if (!snapshot.profile) {
        return { facts: [], factsHash: deps.sha256(canonicalJson({ facts: [] })), regimes: [] };
      }
      return classify({
        profile: snapshot.profile,
        regimes: deps.regimes,
        impact: this.impactOf(snapshot),
        awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
        // Jira's resolution time is real: a drill reads it on its own timeline.
        resolvedAt: resolvedOn(snapshot),
        now: snapshot.now,
        entered: snapshot.facts,
        sha256: deps.sha256,
      });
    },

    impactOf(snapshot) {
      return (
        snapshot.profile &&
        resolveImpact({
          catalogue: snapshot.stored?.catalogue ?? EMPTY_CATALOGUE,
          profile: snapshot.profile,
          regimes: deps.regimes,
          awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
          affected: snapshot.affected,
          organizations: snapshot.organizations,
        })
      );
    },
  };
}

/** When the incident was resolved, on the incident's own timeline; null while open. */
function resolvedOn(snapshot: IncidentSnapshot): string | null {
  const resolved = snapshot.issue.resolvedAt ?? null;
  return resolved === null ? null : incidentNow(snapshot.records, resolved);
}
