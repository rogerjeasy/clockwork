import type { OutputOf } from '@clockwork/shared';

export type NoticeFile = OutputOf<'v1.drafts.export'>;

// The helpers moved to ui-shared when the Portfolio page needed them too (F11).
export { download, fileUrl, type ServerFile } from '@clockwork/ui-shared';
