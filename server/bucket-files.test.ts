import { describe, expect, it, vi } from 'vitest';
import { bucketFiles, hasBucket } from './bucket-files';

const env = {
  SITE_URL: 'https://worldcoffeetour.com',
  BUCKET: 'wct-photos-abc123',
  AWS_ENDPOINT_URL: 'https://t3.storageapi.dev',
  AWS_DEFAULT_REGION: 'auto',
  AWS_ACCESS_KEY_ID: 'key-id-for-tests',
  AWS_SECRET_ACCESS_KEY: 'secret-for-tests',
};

/** The store with no network: `send` records each S3 command. */
function setup(http = vi.fn<(url: string) => Promise<Response>>()) {
  const files = bucketFiles(env, http);
  const send = vi.spyOn(files.client, 'send').mockResolvedValue({} as never);
  const inputs = (): Record<string, unknown>[] =>
    send.mock.calls.map(([command]) => ({
      command: command.constructor.name,
      ...(command.input as Record<string, unknown>),
    }));
  return { files, inputs, http };
}

const SUFFIXED = /^posts\/p1\/cup-[0-9a-f]{12}\.jpg$/;

describe('the photo bucket', () => {
  it('uses the bucket when all its settings are set, and Blob when none is', () => {
    expect(hasBucket(env)).toBe(true);
    expect(hasBucket({ SITE_URL: env.SITE_URL })).toBe(false);
    expect(hasBucket({})).toBe(false);
  });

  it('stops the start when only some bucket settings are set, and names the missing ones only', () => {
    const partial = { ...env, BUCKET: '', AWS_SECRET_ACCESS_KEY: undefined };
    expect(() => hasBucket(partial)).toThrow(
      'The bucket settings are not complete. Set BUCKET, AWS_SECRET_ACCESS_KEY.',
    );
    expect(() => hasBucket({ ...env, SITE_URL: undefined })).toThrow(
      'Set SITE_URL.',
    );
    try {
      hasBucket(partial);
    } catch (error) {
      expect((error as Error).message).not.toContain(env.AWS_ACCESS_KEY_ID);
      expect((error as Error).message).not.toContain(env.AWS_ENDPOINT_URL);
    }
  });

  it('uses path-style URLs when AWS_S3_FORCE_PATH_STYLE is true', async () => {
    const files = bucketFiles({ ...env, AWS_S3_FORCE_PATH_STYLE: 'true' });
    const upload = await files.upload!(
      'posts/p1/cup.jpg',
      'photo',
      'image/jpeg',
    );
    expect(upload.url).toBe('https://t3.storageapi.dev/wct-photos-abc123');
    const read = new URL(await files.signedUrl!('posts/p1/cup-1.jpg'));
    expect(read.host).toBe('t3.storageapi.dev');
    expect(read.pathname).toBe('/wct-photos-abc123/posts/p1/cup-1.jpg');
  });

  it('gives an outside service a signed read of a file on the site, and keeps any other URL', async () => {
    const { files } = setup();
    const signed = new URL(
      await files.readable!(
        'https://worldcoffeetour.com/photos/photos/caf%C3%A9-x/1.jpg',
      ),
    );
    expect(signed.host).toBe('wct-photos-abc123.t3.storageapi.dev');
    expect(decodeURIComponent(signed.pathname)).toBe('/photos/café-x/1.jpg');
    expect(signed.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(signed.searchParams.get('X-Amz-Signature')).toBeTruthy();
    expect(await files.readable!('https://cdn.instagram.com/x.jpg')).toBe(
      'https://cdn.instagram.com/x.jpg',
    );
  });

  it('gives the photos URLs on the site, under /photos', () => {
    expect(setup().files.base).toBe('https://worldcoffeetour.com/photos');
  });

  it('signs a form upload of one file, with its type and the size limit of its kind', async () => {
    const { files } = setup();
    const upload = await files.upload!(
      'posts/p1/cup.jpg',
      'photo',
      'image/jpeg',
    );
    expect(upload.url).toBe('https://wct-photos-abc123.t3.storageapi.dev/');
    const key = upload.fields['key']!;
    expect(key).toMatch(SUFFIXED);
    expect(upload.file).toBe(`https://worldcoffeetour.com/photos/${key}`);
    expect(upload.fields['Content-Type']).toBe('image/jpeg');
    const policy = JSON.parse(
      Buffer.from(upload.fields['Policy']!, 'base64').toString(),
    ) as { conditions: unknown[] };
    expect(policy.conditions).toEqual(
      expect.arrayContaining([
        ['content-length-range', 1, 20 * 1024 * 1024],
        ['eq', '$Content-Type', 'image/jpeg'],
        { key },
      ]),
    );
  });

  it('gives a new key to each upload of the same name', async () => {
    const { files } = setup();
    const a = await files.upload!('posts/p1/cup.jpg', 'photo', 'image/jpeg');
    const b = await files.upload!('posts/p1/cup.jpg', 'photo', 'image/jpeg');
    expect(a.fields['key']).not.toBe(b.fields['key']);
  });

  it('signs a read of a key that stays the same for the hour, so the browser can keep the file', async () => {
    const { files } = setup();
    const at = (iso: string) =>
      files.signedUrl!('posts/p1/cup-1.jpg', new Date(iso));
    const first = new URL(await at('2026-12-09T10:05:00Z'));
    expect(first.host).toBe('wct-photos-abc123.t3.storageapi.dev');
    expect(first.pathname).toBe('/posts/p1/cup-1.jpg');
    expect(first.searchParams.get('X-Amz-Date')).toBe('20261209T100000Z');
    expect(first.searchParams.get('X-Amz-Expires')).toBe('7200');
    expect(await at('2026-12-09T10:55:00Z')).toBe(first.href);
    expect(await at('2026-12-09T11:01:00Z')).not.toBe(first.href);
  });

  it('deletes the object of a URL on the site', async () => {
    const { files, inputs } = setup();
    await files.remove('https://worldcoffeetour.com/photos/posts/p1/cup-1.jpg');
    expect(inputs()).toEqual([
      {
        command: 'DeleteObjectCommand',
        Bucket: 'wct-photos-abc123',
        Key: 'posts/p1/cup-1.jpg',
      },
    ]);
  });

  it('copies a photo from another site into the bucket, with a new key', async () => {
    const http = vi.fn(() =>
      Promise.resolve(
        new Response('jpeg bytes', {
          headers: { 'content-type': 'image/jpeg' },
        }),
      ),
    );
    const { files, inputs } = setup(http);
    const url = await files.copy(
      'https://cdn.instagram.com/x.jpg',
      'posts/p1/cup.jpg',
    );
    const [put] = inputs();
    expect(http).toHaveBeenCalledWith('https://cdn.instagram.com/x.jpg');
    expect(put).toMatchObject({
      command: 'PutObjectCommand',
      Bucket: 'wct-photos-abc123',
      ContentType: 'image/jpeg',
    });
    expect(put!['Key']).toMatch(SUFFIXED);
    expect(url).toBe(
      `https://worldcoffeetour.com/photos/${String(put!['Key'])}`,
    );
  });

  it('does not keep a copy that the other site refuses', async () => {
    const http = vi.fn(() =>
      Promise.resolve(new Response('', { status: 404 })),
    );
    const { files, inputs } = setup(http);
    await expect(
      files.copy('https://cdn.instagram.com/x.jpg', 'posts/p1/cup.jpg'),
    ).rejects.toThrow('HTTP 404');
    expect(inputs()).toEqual([]);
  });
});
