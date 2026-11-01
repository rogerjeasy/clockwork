import { zipSync, type Zippable } from 'fflate';
import type { ArchivePort } from '../../ports/evidencePack';

// fflate (MIT, no dependencies) writes the evidence pack (F7 P5). Every entry
// carries the pack's own time, so the same record always zips to the same bytes.

/** A relative path inside the archive that cannot climb out of its folder when unpacked. */
function checkedPath(path: string): string {
  if (
    path === '' ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.split('/').includes('..')
  ) {
    throw new RangeError(`Not a safe archive path: ${path}`);
  }
  return path;
}

export function createZipArchive(): ArchivePort {
  return {
    zip(files, modifiedAt) {
      const mtime = new Date(modifiedAt);
      const entries: Zippable = {};
      for (const file of files) entries[checkedPath(file.path)] = [file.bytes, { mtime }];
      return zipSync(entries, { level: 6 });
    },
  };
}
