/** A file built on the server: a notice export, an evidence pack or a drill report. */
export interface ServerFile {
  readonly base64: string;
  readonly mediaType: string;
}

/** A blob URL for an exported file; the caller revokes it when it is no longer offered. */
export function fileUrl(file: ServerFile): string {
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: file.mediaType }));
}

/** A blob URL for text built in the page, such as a CSV report; the caller revokes it. */
export function textFileUrl(text: string, mediaType: string): string {
  return URL.createObjectURL(new Blob([text], { type: mediaType }));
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
