import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadText } from '../../src/lib/export-rows';

// downloadText touches only a few DOM calls, so stand them in rather than load a DOM.
function stubDom() {
  const blobs: Blob[] = [];
  const anchor = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: vi.fn() } });
  vi.stubGlobal('URL', {
    createObjectURL: (b: Blob) => {
      blobs.push(b);
      return 'blob:x';
    },
    revokeObjectURL: vi.fn(),
  });
  return blobs;
}

afterEach(() => vi.unstubAllGlobals());

describe('downloadText', () => {
  it('starts a CSV with a byte-order mark so Excel reads it as UTF-8', async () => {
    const blobs = stubDom();
    downloadText('a.csv', 'note\r\nCursor — team', 'text/csv;charset=utf-8;');
    const bytes = new Uint8Array(await blobs[0].arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('leaves JSON exactly as given, so it still parses', async () => {
    const blobs = stubDom();
    downloadText('a.json', '{"a":1}', 'application/json');
    expect(JSON.parse(await blobs[0].text())).toEqual({ a: 1 });
  });
});
