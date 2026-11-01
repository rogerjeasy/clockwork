import type { AttachedFile } from '../../ports/confluence';

/**
 * A Confluence attachment upload as `multipart/form-data`, built by hand:
 * Forge's requestConfluence takes a string or an ArrayBuffer, not FormData.
 */
export function attachmentBody(boundary: string, file: AttachedFile): ArrayBuffer {
  const part = (headers: string, content: Uint8Array | string) =>
    Buffer.concat([
      Buffer.from(`--${boundary}\r\n${headers}\r\n\r\n`, 'utf8'),
      typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content),
      Buffer.from('\r\n', 'utf8'),
    ]);
  const body = Buffer.concat([
    part(
      `Content-Disposition: form-data; name="file"; filename="${file.filename}"\r\nContent-Type: ${file.mediaType}`,
      file.bytes,
    ),
    // No `comment` field: Confluence counts files and comments and, with one of
    // each sent by hand, still refused the upload (spike of 1 Nov 2026).
    part('Content-Disposition: form-data; name="minorEdit"', 'true'),
    Buffer.from(`--${boundary}--\r\n`, 'utf8'),
  ]);
  return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
}
