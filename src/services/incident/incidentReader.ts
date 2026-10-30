import { EMPTY_CATALOGUE, type IncidentImpact } from '@clockwork/shared/impact';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import type { EnteredFact } from '../../domain/classify/facts';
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

export interface IncidentReaderDeps {
  readonly jira: JiraPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly catalogue: ImpactCataloguePort;
  readonly organizations: OrganizationsPort;
  readonly access: AccessPort;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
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
  readonly access: ProjectAccess;
  readonly stored: StoredCatalogue | null;
  readonly organizations: OrganizationsOnIncident;
}

export interface IncidentReader {
  /** Reads the incident as the caller; Jira refuses one they cannot browse. */
  read(issueKey: string, accountId: string): Promise<IncidentSnapshot>;
  /** What the incident touches; null without an entity profile. */
  impactOf(snapshot: IncidentSnapshot): IncidentImpact | null;
}

/** One way to read an incident for the Impact and Classify tabs, so the two never disagree. */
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
        now: deps.now(),
        profile,
        records: loaded.records,
        affected: loaded.affected,
        facts: loaded.facts,
        access,
        stored,
        organizations,
      };
    },

    impactOf(snapshot) {
      return (
        snapshot.profile &&
        resolveImpact({
          catalogue: snapshot.stored?.catalogue ?? EMPTY_CATALOGUE,
          profile: snapshot.profile,
          regimes: deps.regimes,
          awarenessAt: snapshot.issue.createdAt,
          affected: snapshot.affected,
          organizations: snapshot.organizations,
        })
      );
    },
  };
}
