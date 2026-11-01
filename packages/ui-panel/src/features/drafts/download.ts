import type { OutputOf } from '@clockwork/shared';

export type NoticeFile = OutputOf<'v1.drafts.export'>;

/** A file built on the server: a notice export or an evidence pack. */
export interface ServerFile {
  readonly base64: string;
  readonly mediaType: string;
}

/** A blob URL for an exported file; the caller revokes it when it is no longer offered. */
export function fileUrl(file: ServerFile): string {
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: file.mediaType }));
}

/**
 * Hands the file to the browser. Forge's iframe allows downloads a click starts
 * (F5.2 spike), so this runs in the click's own task or right after its request.
 */
export function download(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
}
