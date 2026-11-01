import { EVIDENCE_COPY, type RecordSiteView, type RoleMapping } from '@clockwork/shared';
import { RuleError } from '../../platform/errors';
import type { ConfluencePort, ConfluenceReach } from '../../ports/confluence';
import type { RecordStatePort, SpaceState } from '../../ports/recordState';

// The Regulatory Records space (F7 C1, C2, C9): created by Clockwork the first
// time it is needed, read by the groups holding an evidence role, and opened to
// a Jira admin who asks for access from the Setup page.

const C = EVIDENCE_COPY.record;

/** The space Clockwork creates on a site's first record (F7 C1). */
export const RECORD_SPACE = {
  key: 'CWRR',
  name: C.spaceName,
  description: C.spaceDescription,
} as const;
/** Keys it may take, in order: a space it did not create is never written to (anyone may have made it). */
const SPACE_KEYS = [
  RECORD_SPACE.key,
  ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${RECORD_SPACE.key}${String(n)}`),
];

/** The roles that read the evidence, whose groups read the space (F7 V1, C2). */
const EVIDENCE_ROLES = ['compliance', 'legal', 'dpo', 'executive', 'auditor'] as const;

type Available = Extract<ConfluenceReach, { status: 'available' }>;

export interface RecordSpaceDeps {
  readonly confluence: ConfluencePort;
  readonly state: RecordStatePort;
  readonly roleMapping: () => Promise<RoleMapping | null>;
  readonly now: () => string;
}

export interface RecordSpace {
  /** The space, created now if none exists. */
  ensure(reach: Available): Promise<SpaceState>;
  /** Gives the space to exactly the groups holding an evidence role. */
  syncReaders(): Promise<void>;
  /** For the Setup page. */
  siteView(): Promise<RecordSiteView>;
  /** Makes the Jira admin an admin of the space, creating it if needed. */
  grantAccess(accountId: string): Promise<void>;
}

/** Groups mapped to an evidence role, each once; project roles cannot grant Confluence access. */
function readerGroups(mapping: RoleMapping | null): string[] {
  const ids = EVIDENCE_ROLES.flatMap((role) =>
    (mapping?.roles[role] ?? []).flatMap((p) => (p.kind === 'group' ? [p.groupId] : [])),
  );
  return [...new Set(ids)];
}

/** An evidence role whose mapping names project roles and no group: nobody gets the space through it. */
function projectRolesOnly(mapping: RoleMapping | null): boolean {
  return EVIDENCE_ROLES.some((role) => {
    const principals = mapping?.roles[role] ?? [];
    return principals.length > 0 && principals.every((p) => p.kind === 'project_role');
  });
}

export function createRecordSpace(deps: RecordSpaceDeps): RecordSpace {
  const { confluence, state } = deps;

  async function reachNow(): Promise<ConfluenceReach> {
    const reach = await confluence.reach();
    await state.saveReach({ status: reach.status, at: deps.now() });
    return reach;
  }

  const keeper: RecordSpace = {
    async ensure(reach) {
      const saved = await state.space();
      if (saved) return saved;
      const readers = readerGroups(await deps.roleMapping());
      for (const key of SPACE_KEYS) {
        if (await confluence.findSpace(key)) continue;
        const space = await confluence.createSpace(
          { ...RECORD_SPACE, key, readerGroupIds: readers },
          reach,
        );
        // A private space, on a site without space roles, keeps the access Confluence gives it.
        const managedAccess = reach.mode === 'roles';
        const created: SpaceState = {
          spaceId: space.id,
          spaceKey: space.key,
          url: space.url,
          mode: reach.mode,
          managedAccess,
          readerGroupIds: managedAccess ? readers : [],
        };
        await state.saveSpace(created);
        return created;
      }
      throw new RuleError(C.noFreeKey);
    },

    async syncReaders() {
      const space = await state.space();
      if (!space?.managedAccess) return;
      const wanted = readerGroups(await deps.roleMapping());
      // Only the groups Clockwork granted are taken back; others are a Confluence admin's.
      const add = wanted.filter((id) => !space.readerGroupIds.includes(id));
      const remove = space.readerGroupIds.filter((id) => !wanted.includes(id));
      if (add.length === 0 && remove.length === 0) return;
      await confluence.updateReaders(
        { id: space.spaceId, key: space.spaceKey, url: space.url },
        { add, remove },
      );
      await state.saveSpace({ ...space, readerGroupIds: wanted });
    },

    async siteView() {
      const mapping = await deps.roleMapping();
      const only = projectRolesOnly(mapping);
      const space = await state.space();
      if (space) {
        return {
          status: 'ready',
          space: {
            key: space.spaceKey,
            url: space.url,
            managedAccess: space.managedAccess,
            readerGroups: space.managedAccess ? space.readerGroupIds.length : 0,
          },
          projectRolesOnly: only,
        };
      }
      const reach = await reachNow();
      return {
        status: reach.status === 'available' ? 'not_created' : 'not_connected',
        space: null,
        projectRolesOnly: only,
      };
    },

    async grantAccess(accountId) {
      const reach = await reachNow();
      if (reach.status === 'unavailable') throw new RuleError(C.notConnected);
      const space = await keeper.ensure(reach);
      if (space.mode === 'legacy') throw new RuleError(C.privateSpace);
      await confluence.addAdmin(
        { id: space.spaceId, key: space.spaceKey, url: space.url },
        accountId,
      );
    },
  };
  return keeper;
}
