import type { EvidenceReport } from '../domain/evidence/report';

// Confluence as the Regulatory Record needs it (F7.3): one restricted space,
// one page per incident, files attached to it. Every call is made as the app.

/** How the site controls space access: role assignments, or the legacy permissions. */
export type SpaceAccessMode = 'roles' | 'legacy';

/** What Clockwork can do in Confluence on this site. */
export type ConfluenceReach =
  | { readonly status: 'available'; readonly mode: SpaceAccessMode; readonly appAccountId: string }
  /** Clockwork is not connected to Confluence here, or the site has none. */
  | { readonly status: 'unavailable' };

export interface RecordSpace {
  readonly id: string;
  readonly key: string;
  /** The space's address, for the admin page to link. */
  readonly url: string | null;
}

export interface RecordPageRef {
  readonly id: string;
  readonly version: number;
  /** The page's address, for the Evidence tab to link. */
  readonly url: string | null;
}

export interface NewSpace {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  /** Groups that may read it: those mapped to an evidence role (F7 C1, C2). */
  readonly readerGroupIds: readonly string[];
}

export interface ConfluencePort {
  reach(): Promise<ConfluenceReach>;
  findSpace(key: string): Promise<RecordSpace | null>;
  /** Creates the space, restricted to the app and the reader groups. */
  createSpace(
    space: NewSpace,
    reach: Extract<ConfluenceReach, { status: 'available' }>,
  ): Promise<RecordSpace>;
  /** Makes a person an admin of the space: the Jira admin who asks for access (F7 C9). */
  addAdmin(space: RecordSpace, accountId: string): Promise<void>;
  /**
   * Gives groups the viewer role and takes it from others. Only the groups
   * named change: a group a Confluence admin added keeps its access.
   */
  updateReaders(
    space: RecordSpace,
    change: { readonly add: readonly string[]; readonly remove: readonly string[] },
  ): Promise<void>;
  findPage(spaceId: string, title: string): Promise<RecordPageRef | null>;
  /** Creates the incident's page, written from its evidence record (F7 C3). */
  createPage(spaceId: string, title: string, report: EvidenceReport): Promise<RecordPageRef>;
  /** Writes the next version; `version` is the one read. */
  updatePage(
    page: RecordPageRef,
    title: string,
    report: EvidenceReport,
    message: string,
  ): Promise<RecordPageRef>;
  /** Moves a page and its attachments to the space's trash; one already gone is fine (F7 C10). */
  removePage(pageId: string): Promise<void>;
  /** Uploads a file, as a new version when the page already has one by that name. */
  attach(pageId: string, file: AttachedFile): Promise<void>;
}

export interface AttachedFile {
  readonly filename: string;
  readonly mediaType: string;
  readonly bytes: Uint8Array;
}
