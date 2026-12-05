import { afterEach, describe, expect, it, vi } from 'vitest';
import { download, fileUrl, textFileUrl } from './download';

describe('downloads (F5.2, F7.2, F11)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('turns a server file and page text into blob URLs of their media type', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return `blob:clockwork/${String(blobs.length)}`;
    });
    expect(fileUrl({ base64: btoa('PDF'), mediaType: 'application/pdf' })).toBe('blob:clockwork/1');
    expect(textFileUrl('a,b\n', 'text/csv')).toBe('blob:clockwork/2');
    expect(blobs.map((blob) => blob.type)).toEqual(['application/pdf', 'text/csv']);
    await expect(blobs[1]?.text()).resolves.toBe('a,b\n');
  });

  it('hands the file to the browser with its name, and leaves nothing behind', () => {
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    download('blob:clockwork/1', 'portfolio.csv');
    expect(clicked).toEqual(['portfolio.csv']);
    expect(document.querySelector('a')).toBeNull();
  });
});
