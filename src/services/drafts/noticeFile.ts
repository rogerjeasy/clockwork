import type { NoticeFormat, OutputOf } from '@clockwork/shared';
import { noticeJson, type NoticeDocument } from '../../domain/drafts/export';
import type { NoticeRendererPort } from '../../ports/noticeRenderer';

const MEDIA_TYPE = {
  pdf: 'application/pdf',
  json: 'application/json',
} as const satisfies Record<NoticeFormat, string>;

/** A notice as the file a person downloads (F5.2 E5, E6), named so a folder of them sorts by incident. */
export async function noticeFile(
  doc: NoticeDocument,
  format: NoticeFormat,
  renderer: NoticeRendererPort,
): Promise<OutputOf<'v1.drafts.export'>> {
  const filename = `${doc.issueKey}-${doc.regime}-${doc.report.id}-v${String(doc.version)}.${format}`;
  const file =
    format === 'pdf'
      ? await renderer.pdf(doc)
      : {
          bytes: new TextEncoder().encode(`${JSON.stringify(noticeJson(doc), null, 2)}\n`),
          approximated: false,
        };
  return {
    filename,
    mediaType: MEDIA_TYPE[format],
    base64: Buffer.from(file.bytes).toString('base64'),
    masked: doc.masked,
    approximated: file.approximated,
  };
}
