// In-memory Confluence and record state for the record sync tests (F7.3).
// They behave like the adapters' contracts: titles are unique in a space,
// page versions count up, and an attachment by the same name is a new version.
import { NotFoundError, UpstreamUnavailable } from '../platform/errors';
import type {
  AttachedFile,
  ConfluencePort,
  ConfluenceReach,
  NewSpace,
  RecordPageRef,
  RecordSpace,
} from '../ports/confluence';
import type { RecordStatePort } from '../ports/recordState';
import type { EvidenceReport } from '../domain/evidence/report';

interface Page {
  readonly id: string;
  readonly spaceId: string;
  title: string;
  version: number;
  report: EvidenceReport;
  readonly attachments: AttachedFile[];
}

export function createFakeConfluence(
  reach: ConfluenceReach = {
    status: 'available',
    mode: 'roles',
    appAccountId: 'app-clockwork',
  },
) {
  const spaces: (RecordSpace & {
    readers: string[];
    admins: string[];
    created: NewSpace | null;
  })[] = [];
  const pages: Page[] = [];
  let ids = 0;
  /** Makes the next page update fail as a stale version would. */
  let staleNext = false;
  const port: ConfluencePort = {
    reach: () => Promise.resolve(reach),
    findSpace: (key) => Promise.resolve(spaces.find((s) => s.key === key) ?? null),
    createSpace(space) {
      const created = {
        id: `space-${String((ids += 1))}`,
        key: space.key,
        url: `https://wiki/spaces/${space.key}`,
        readers: [...space.readerGroupIds],
        admins: [],
        created: space,
      };
      spaces.push(created);
      return Promise.resolve(created);
    },
    addAdmin(space, accountId) {
      const found = spaces.find((s) => s.id === space.id);
      if (!found) return Promise.reject(new NotFoundError());
      found.admins = [...new Set([...found.admins, accountId])];
      return Promise.resolve();
    },
    updateReaders(space, change) {
      const found = spaces.find((s) => s.id === space.id);
      if (!found) return Promise.reject(new NotFoundError());
      found.readers = [
        ...found.readers.filter((id) => !change.remove.includes(id)),
        ...change.add.filter((id) => !found.readers.includes(id)),
      ];
      return Promise.resolve();
    },
    findPage(spaceId, title) {
      const page = pages.find((p) => p.spaceId === spaceId && p.title === title);
      return Promise.resolve(page ? ref(page) : null);
    },
    createPage(spaceId, title, report) {
      if (pages.some((p) => p.spaceId === spaceId && p.title === title)) {
        return Promise.reject(
          new UpstreamUnavailable(undefined, { retryable: false, status: 400 }),
        );
      }
      const page: Page = {
        id: `page-${String((ids += 1))}`,
        spaceId,
        title,
        version: 1,
        report,
        attachments: [],
      };
      pages.push(page);
      return Promise.resolve(ref(page));
    },
    updatePage(seen, title, report) {
      const page = pages.find((p) => p.id === seen.id);
      if (!page) return Promise.reject(new NotFoundError());
      if (staleNext || seen.version !== page.version) {
        staleNext = false;
        return Promise.reject(
          new UpstreamUnavailable(undefined, { retryable: false, status: 409 }),
        );
      }
      page.title = title;
      page.report = report;
      page.version += 1;
      return Promise.resolve(ref(page));
    },
    removePage(pageId) {
      const index = pages.findIndex((p) => p.id === pageId);
      if (index >= 0) pages.splice(index, 1);
      return Promise.resolve();
    },
    attach(pageId, file) {
      const page = pages.find((p) => p.id === pageId);
      if (!page) return Promise.reject(new NotFoundError());
      page.attachments.push(file);
      return Promise.resolve();
    },
  };
  const ref = (page: Page): RecordPageRef => ({
    id: page.id,
    version: page.version,
    url: `https://wiki/pages/${page.id}`,
  });
  return {
    port,
    spaces,
    pages,
    staleNext: () => {
      staleNext = true;
    },
    /** Someone edits the page in Confluence, so Clockwork's saved version is behind. */
    editElsewhere: (pageId: string) => {
      const page = pages.find((p) => p.id === pageId);
      if (page) page.version += 1;
    },
  };
}

export function createMemoryRecordState(): RecordStatePort & {
  readonly docs: Map<string, unknown>;
} {
  const docs = new Map<string, unknown>();
  const get = <T>(id: string) => Promise.resolve((docs.get(id) as T | undefined) ?? null);
  const put = (id: string, doc: unknown) => {
    docs.set(id, structuredClone(doc));
    return Promise.resolve();
  };
  return {
    docs,
    reach: () => get('reach'),
    saveReach: (state) => put('reach', state),
    space: () => get('space'),
    saveSpace: (state) => put('space', state),
    incident: (issueId) => get(`incident:${issueId}`),
    saveIncident: (issueId, state) => put(`incident:${issueId}`, state),
    clearIncident: (issueId) => {
      docs.delete(`incident:${issueId}`);
      return Promise.resolve();
    },
  };
}
