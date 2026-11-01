import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createZipArchive } from './zipArchive';

const text = (value: string) => new TextEncoder().encode(value);

describe('ZipArchive', () => {
  it('packs the files under their paths, byte for byte, readable by any unzip', () => {
    const files = [
      { path: 'manifest.json', bytes: text('{"a":1}') },
      {
        path: 'notices/INC-412-eu-dora-initial-v2.pdf',
        bytes: new Uint8Array([37, 80, 68, 70, 0, 255]),
      },
    ];
    const zip = createZipArchive().zip(files, '2026-11-14T06:00:00.000Z');
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const back = unzipSync(zip);
    expect(Object.keys(back)).toEqual(files.map((f) => f.path));
    for (const file of files) expect(back[file.path]).toEqual(file.bytes);
  });

  it('builds the same bytes for the same files and time', () => {
    const archive = createZipArchive();
    const files = [{ path: 'a.txt', bytes: text('same') }];
    expect(archive.zip(files, '2026-11-14T06:00:00.000Z')).toEqual(
      archive.zip(files, '2026-11-14T06:00:00.000Z'),
    );
  });

  it('refuses a path that could leave the folder it is unpacked into', () => {
    const archive = createZipArchive();
    for (const path of ['../x', '/etc/x', 'a\\b', '']) {
      expect(() => archive.zip([{ path, bytes: text('x') }], '2026-11-14T06:00:00.000Z')).toThrow(
        RangeError,
      );
    }
  });
});
