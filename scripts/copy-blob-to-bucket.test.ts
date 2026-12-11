import { describe, expect, it, vi } from 'vitest';
import { blobUrlsIn, copyObjects, keyOf } from './copy-blob-to-bucket.mjs';

const BLOB = 'https://abc123.public.blob.vercel-storage.com';

describe('the copy of the Blob files to the bucket', () => {
  it('finds the Blob URLs in a column or in the Markdown of a story', () => {
    expect(
      blobUrlsIn(
        `"Text ![cup](${BLOB}/posts/p1/cup-x.jpg) and (${BLOB}/photos/caf%C3%A9-x/1.jpg)."`,
      ),
    ).toEqual([
      `${BLOB}/posts/p1/cup-x.jpg`,
      `${BLOB}/photos/caf%C3%A9-x/1.jpg`,
    ]);
    expect(blobUrlsIn('https://scontent.cdninstagram.com/x.jpg')).toEqual([]);
    expect(blobUrlsIn(null)).toEqual([]);
  });

  it('keeps the path of the Blob file as the key, with its letters decoded', () => {
    expect(keyOf(`${BLOB}/photos/caf%C3%A9-x/1.jpg`)).toBe(
      'photos/café-x/1.jpg',
    );
  });

  const fakes = (inBucket: string[]) => ({
    has: vi.fn((key: string) => Promise.resolve(inBucket.includes(key))),
    download: vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('bad.jpg')
          ? new Response('', { status: 404 })
          : new Response('bytes', { headers: { 'content-type': 'image/png' } }),
      ),
    ),
    put: vi.fn(() => Promise.resolve()),
    log: vi.fn(),
  });

  it('copies each file that is not in the bucket yet, with its type', async () => {
    const io = fakes(['posts/p1/a.jpg']);
    const counts = await copyObjects(
      [`${BLOB}/posts/p1/a.jpg`, `${BLOB}/posts/p1/b.jpg`],
      io,
    );
    expect(counts).toEqual({ copied: 1, skipped: 1 });
    expect(io.put).toHaveBeenCalledTimes(1);
    expect(io.put).toHaveBeenCalledWith(
      'posts/p1/b.jpg',
      expect.any(Uint8Array),
      'image/png',
    );
  });

  it('writes nothing in a dry run', async () => {
    const io = fakes([]);
    const counts = await copyObjects([`${BLOB}/posts/p1/b.jpg`], {
      ...io,
      dryRun: true,
    });
    expect(counts).toEqual({ copied: 1, skipped: 0 });
    expect(io.download).not.toHaveBeenCalled();
    expect(io.put).not.toHaveBeenCalled();
  });

  it('stops before it writes when a key is one that the /photos route refuses', async () => {
    const io = fakes([]);
    await expect(
      copyObjects([`${BLOB}/posts/p1/b.jpg`, `${BLOB}/misc/a%20b.jpg`], {
        ...io,
        dryRun: true,
      }),
    ).rejects.toThrow('The /photos route refuses these keys: misc/a b.jpg');
    expect(io.has).not.toHaveBeenCalled();
    expect(io.put).not.toHaveBeenCalled();
  });

  it('stops at a file that it cannot download', async () => {
    const io = fakes([]);
    await expect(
      copyObjects([`${BLOB}/posts/p1/bad.jpg`, `${BLOB}/posts/p1/b.jpg`], io),
    ).rejects.toThrow('posts/p1/bad.jpg: HTTP 404');
    expect(io.put).not.toHaveBeenCalled();
  });
});
