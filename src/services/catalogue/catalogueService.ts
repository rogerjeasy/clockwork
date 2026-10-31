import {
  EMPTY_CATALOGUE,
  parseImpactCatalogue,
  type ImpactCatalogue,
} from '@clockwork/shared/impact';
import type { InputOf, OutputOf } from '@clockwork/shared';
import { allows } from '../../domain/access/policy';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { applyCatalogueChange, catalogueChanges } from '../../domain/impact/catalogueEdit';
import { RuleError, ValidationError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { JiraPort } from '../../ports/jira';
import type { OrganizationsPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { MAX_SETTING_BYTES, type SettingVersion } from '../../ports/settings';
import { peopleNamed } from '../settings/people';
import { saveSetting } from '../settings/saveSetting';

type View = OutputOf<'v1.catalogue.get'>;
const HISTORY = 50;
const FULL =
  'The catalogue has reached the most Clockwork can store in one version (1 MB). Remove services, customers or clauses you no longer need, or shorten long clause wording.';

export interface CatalogueServiceDeps {
  readonly catalogue: ImpactCataloguePort;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly access: Pick<AccessPort, 'forSite'>;
  /** Read as the user, to link a customer to a JSM organisation (C7). */
  readonly organizations: Pick<OrganizationsPort, 'all'>;
  readonly jira: Pick<JiraPort, 'getUsers'>;
  readonly sha256: Hasher;
  readonly now: () => string;
}

export interface CatalogueService {
  get(accountId: string): Promise<View>;
  change(accountId: string, input: InputOf<'v1.catalogue.change'>): Promise<View>;
  organizations(): Promise<OutputOf<'v1.catalogue.organizations'>>;
  history(): Promise<OutputOf<'v1.catalogue.history'>>;
}

/**
 * The services, customers and contracts editor (F1.2): everyone reads it;
 * Jira admins and Compliance and Account Owners granted through a group change
 * it, one item at a time, each a version in the catalogue's log (C2–C4).
 */
export function createCatalogueService(deps: CatalogueServiceDeps): CatalogueService {
  async function view(accountId: string, current: SettingVersion<ImpactCatalogue> | null) {
    const [profile, site] = await Promise.all([
      deps.profiles.get(),
      deps.access.forSite({ accountId }),
    ]);
    return {
      catalogue: current?.doc ?? null,
      changed: current && { version: current.version, at: current.at, by: current.by },
      entities: (profile?.entities ?? []).map(({ id, name }) => ({ id, name })),
      canEdit: allows('catalogue.edit', { ...site, canEditIssues: false }),
      people: await peopleNamed(deps.jira, [current?.by ?? null]),
    };
  }

  function build(current: ImpactCatalogue, input: InputOf<'v1.catalogue.change'>): ImpactCatalogue {
    const applied = applyCatalogueChange(current, input.change);
    if ('refusal' in applied) throw new RuleError(applied.refusal);
    // Every read validates, so a change that would not is refused, with the reason.
    const valid = parseImpactCatalogue(applied);
    if (!valid.success) {
      throw new ValidationError(valid.error.issues[0]?.message, { cause: valid.error });
    }
    const json = canonicalJson(valid.data);
    if (json === canonicalJson(current)) throw new ValidationError('Nothing changed.');
    if (new TextEncoder().encode(json).length > MAX_SETTING_BYTES) throw new ValidationError(FULL);
    return valid.data;
  }

  return {
    async get(accountId) {
      return view(accountId, await deps.catalogue.current());
    },

    change: (accountId, input) =>
      saveSetting(
        { store: deps.catalogue, sha256: deps.sha256, now: deps.now },
        {
          action: 'catalogue_change',
          input,
          by: accountId,
          reason: null,
          build: (current) => Promise.resolve(build(current?.doc ?? EMPTY_CATALOGUE, input)),
          answer: async () => view(accountId, await deps.catalogue.current()),
        },
      ),

    async organizations() {
      const organizations = await deps.organizations.all();
      return { organizations: organizations.map(({ id, name }) => ({ id, name })) };
    },

    async history() {
      // One more than shown, so the oldest entry shown is compared with its predecessor.
      const versions = await deps.catalogue.history(HISTORY + 1);
      const entries = versions.slice(0, HISTORY).map((version, index) => ({
        version: version.version,
        at: version.at,
        by: version.by,
        changes: catalogueChanges(versions[index + 1]?.doc ?? null, version.doc),
      }));
      return {
        entries,
        people: await peopleNamed(
          deps.jira,
          entries.map((e) => e.by),
        ),
      };
    },
  };
}
