import type { OutputOf } from '@clockwork/shared';

export { download, fileUrl, type ServerFile } from '@clockwork/ui-shared';

export type NoticeFile = OutputOf<'v1.drafts.export'>;
