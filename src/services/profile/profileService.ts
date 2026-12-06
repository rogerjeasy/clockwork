import type { OutputOf } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import type { Hasher } from '../../domain/evidence/chain';
import { profileChanges } from '../../domain/profile/changes';
import { entityReadiness } from '../../domain/profile/readiness';
import { RuleError, ValidationError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { IncidentSearchPort, JiraPort } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import type { SettingVersion } from '../../ports/settings';
import { peopleNamed } from '../settings/people';
import { regimeSummary } from '../settings/regimeSummary';
import { saveSetting } from '../settings/saveSetting';
import { profileEffects } from './profileEffects';
import { changeView, readinessView } from './views';

type View = OutputOf<'v1.profile.get'>;
/** An edit as the handler hands it over, parsed: the profile with its defaults filled. */
interface ProfileEdit {
  readonly profile: EntityProfile;
  readonly expectedVersion: number;
}
interface ProfileSave extends ProfileEdit {
  readonly reason: string | null;
  readonly idempotencyKey: string;
}
type Review = OutputOf<'v2.profile.review'>;
type History = OutputOf<'v2.profile.history'>;

const CHANGED =
  'Someone changed the entity profile since you opened it. Reload the page to see their change, then make yours again.';
const REASON_NEEDED =
  'This change removes obligations that already have a decision, draft or submission. Say why, then save.';
const HISTORY = 50;

/**
 * The profile as a reader who may not edit it sees it: regulator contacts are
 * people's names, emails and phone numbers, so only editors receive them
 * (security review, 6 Dec 2026). Notices still carry them, behind `draft.view`.
 */
function withoutContacts(profile: EntityProfile): EntityProfile {
  return {
    ...profile,
    entities: profile.entities.map((entity) => {
      const copy = { ...entity };
      delete copy.contacts;
      return copy;
    }),
  };
}

export interface ProfileServiceDeps {
  readonly profiles: ProfileStorePort;
  readonly access: Pick<AccessPort, 'forSite'>;
  /** Acts as the user, so a review covers only the incidents the editor can open. */
  readonly search: IncidentSearchPort;
  readonly incidents: Pick<IncidentStorePort, 'activeSince' | 'loadMany'>;
  readonly jira: Pick<JiraPort, 'getUsers'>;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly sha256: Hasher;
}

export interface ProfileService {
  get(accountId: string): Promise<View>;
  review(input: ProfileEdit): Promise<Review>;
  save(accountId: string, input: ProfileSave): Promise<View>;
  history(): Promise<History>;
}

/**
 * The Entity Profile page (F1.1): everyone reads it; Jira admins and
 * Compliance Owners granted through a group edit it, one reviewed change at a
 * time, each a version in the profile's log (P2, P5, P7).
 */
export function createProfileService(deps: ProfileServiceDeps): ProfileService {
  const readinessOf = (profile: EntityProfile | null, now: string) =>
    (profile?.entities ?? []).map((entity) =>
      readinessView(entityReadiness(entity, deps.regimes, now)),
    );

  async function view(accountId: string, current: SettingVersion<EntityProfile> | null) {
    const now = deps.now();
    const site = await deps.access.forSite({ accountId });
    const canEdit = allows('profile.edit', { ...site, canEditIssues: false });
    const doc = current?.doc ?? null;
    return {
      profile: doc && (canEdit ? doc : withoutContacts(doc)),
      changed: current && { version: current.version, at: current.at, by: current.by },
      readiness: readinessOf(doc, now),
      regimes: deps.regimes.map(regimeSummary),
      canEdit,
      people: await peopleNamed(deps.jira, [current?.by ?? null]),
    };
  }

  async function assess(input: ProfileEdit) {
    const current = await deps.profiles.current();
    if ((current?.version ?? 0) !== input.expectedVersion) throw new RuleError(CHANGED);
    const now = deps.now();
    const changes = profileChanges(current?.doc ?? null, input.profile).map(changeView);
    // A first profile cannot remove or move anything: no incident has clocks yet.
    const scan = current
      ? await profileEffects(deps, { before: current.doc, after: input.profile }, now)
      : { effects: [], truncated: false, removesRecorded: false };
    return {
      changes,
      readiness: readinessOf(input.profile, now),
      effects: [...scan.effects],
      truncated: scan.truncated,
      reasonRequired: scan.removesRecorded,
    };
  }

  return {
    async get(accountId) {
      return view(accountId, await deps.profiles.current());
    },

    review: assess,

    save: (accountId, input) =>
      saveSetting(
        { store: deps.profiles, sha256: deps.sha256, now: deps.now },
        {
          action: 'profile_save',
          input: { ...input },
          by: accountId,
          reason: input.reason,
          async build() {
            const review = await assess(input);
            if (review.changes.length === 0) throw new ValidationError('Nothing changed.');
            if (review.reasonRequired && input.reason === null) {
              throw new ValidationError(REASON_NEEDED);
            }
            return input.profile;
          },
          answer: async () => view(accountId, await deps.profiles.current()),
        },
      ),

    async history() {
      // One more than shown, so the oldest entry shown is compared with its predecessor.
      const versions = await deps.profiles.history(HISTORY + 1);
      const entries = versions.slice(0, HISTORY).map((version, index) => ({
        version: version.version,
        at: version.at,
        by: version.by,
        reason: version.reason,
        changes: profileChanges(versions[index + 1]?.doc ?? null, version.doc).map(changeView),
      }));
      return {
        entries,
        people: await peopleNamed(
          deps.jira,
          entries.map((entry) => entry.by),
        ),
      };
    },
  };
}
