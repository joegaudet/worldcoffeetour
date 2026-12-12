import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { memoryPosts, type PostRow } from './posts-store';
import { blobHost, type PhotoFiles } from './blob-files';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const headers = {
  authorization: `Bearer ${env.STUDIO_API_TOKEN}`,
  'content-type': 'application/json',
};

const row = (over: Partial<PostRow>): PostRow => ({
  id: 'p',
  slug: 'p',
  title: 'WIP Coffee',
  caption: 'A good cup #worldcoffeetour',
  status: 'draft',
  rating: '5',
  visited: '2025-08-29',
  cafe: 'WIP Coffee',
  city: 'Valparaíso',
  country: 'Chile',
  photos: 2,
  cover: 'https://blob.example/wip-1.jpg',
  hasStory: false,
  pinned: true,
  ...over,
});

function setup(store: Partial<PhotoFiles> = {}) {
  const render = vi.fn<Render>((request) =>
    Promise.resolve({
      status: 200,
      head: '',
      body: '<main>page</main>',
      headers: {},
      state: { url: request.url, props: request.props },
    }),
  );
  const loadTour = vi.fn(() => Promise.resolve([]));
  const repo = { loadTour } as unknown as Repo;
  const posts = memoryPosts([
    row({ id: 'ready', slug: '2025-08-29-wip-coffee' }),
    row({
      id: 'ig',
      slug: 'ig-dgl8',
      title: 'Fitting that the first stop',
      caption: 'Fitting that the first stop on the #worldcoffeetour',
      rating: null,
      cafe: 'Fitting that the first stop',
      city: null,
      country: null,
      pinned: false,
    }),
  ]);
  const files = {
    base: 'https://store.public.blob.vercel-storage.com',
    token: vi.fn((pathname: string) =>
      Promise.resolve(`token-for-${pathname}`),
    ),
    remove: vi.fn<(url: string) => Promise<void>>(() => Promise.resolve()),
    copy: vi.fn(() => Promise.resolve('')),
  };
  const app = createServer({
    render,
    env,
    repo,
    store: memoryStore(),
    posts,
    files: { ...files, ...store },
    assets: { scripts: ['/islands/client.js'] },
  });
  const call = (method: string, path: string, body?: unknown) =>
    app.request(`/studio/api${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { app, call, loadTour, files, posts };
}

type Photo = {
  id: string;
  url: string;
  caption: string | null;
  width: number | null;
  height: number | null;
};
const photosOf = async (res: Response) =>
  ((await res.json()) as { post: { photos: Photo[] } }).post.photos;
const BLOB = 'https://store.public.blob.vercel-storage.com';

describe('the photos of a post', () => {
  it('gives a client token for one upload under the folder of the post', async () => {
    const { call, files } = setup();
    const res = await call('POST', '/posts/ready/photos/token', {
      type: 'blob.generate-client-token',
      payload: {
        pathname: 'posts/ready/cup.jpg',
        clientPayload: null,
        multipart: false,
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      clientToken: 'token-for-posts/ready/cup.jpg',
    });
    expect(files.token).toHaveBeenCalledWith('posts/ready/cup.jpg', 'photo');
  });

  it('refuses a token for another folder, an unknown post, or another event', async () => {
    const { call, files } = setup();
    const ask = (
      id: string,
      pathname: string,
      type = 'blob.generate-client-token',
    ) =>
      call('POST', `/posts/${id}/photos/token`, {
        type,
        payload: { pathname, clientPayload: null, multipart: false },
      });
    expect((await ask('ready', 'posts/ig/cup.jpg')).status).toBe(400);
    expect((await ask('ready', 'posts/ready/../ig/cup.jpg')).status).toBe(400);
    expect((await ask('nope', 'posts/nope/cup.jpg')).status).toBe(404);
    expect(
      (await ask('ready', 'posts/ready/cup.jpg', 'blob.upload-completed'))
        .status,
    ).toBe(400);
    expect(files.token).not.toHaveBeenCalled();
  });

  it('adds an uploaded photo at the end, with its size and caption', async () => {
    const { call } = setup();
    const url = `${BLOB}/posts/ready/cup-x1.jpg`;
    const res = await call('POST', '/posts/ready/photos', {
      url,
      width: 1080,
      height: 1350,
      caption: 'The bar',
    });
    expect(res.status).toBe(201);
    const photos = await photosOf(res);
    expect(photos).toHaveLength(3);
    expect(photos[2]).toMatchObject({
      url,
      width: 1080,
      height: 1350,
      caption: 'The bar',
    });
  });

  it('refuses a photo that is not in the Blob folder of the post', async () => {
    const { call } = setup();
    const add = (url: string) =>
      call('POST', '/posts/ready/photos', { url, width: 10, height: 10 });
    expect((await add('https://evil.example/posts/ready/a.jpg')).status).toBe(
      400,
    );
    expect((await add(`${BLOB}/posts/ig/a.jpg`)).status).toBe(400);
    expect(
      (
        await add(
          `http://store.public.blob.vercel-storage.com/posts/ready/a.jpg`,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call('POST', '/posts/ready/photos', {
          url: `${BLOB}/posts/ready/a.jpg`,
          width: -1,
        })
      ).status,
    ).toBe(400);
  });

  it('puts the photos in a new order, and refuses a list that is not the photos of the post', async () => {
    const { call } = setup();
    const before = await photosOf(await call('GET', '/posts/ready'));
    const order = before.map((p) => p.id).reverse();
    const res = await call('PATCH', '/posts/ready/photos', { order });
    expect(res.status).toBe(200);
    expect((await photosOf(res)).map((p) => p.id)).toEqual(order);
    expect(
      (await call('PATCH', '/posts/ready/photos', { order: order.slice(1) }))
        .status,
    ).toBe(400);
    expect(
      (
        await call('PATCH', '/posts/ready/photos', {
          order: [order[0], order[0]],
        })
      ).status,
    ).toBe(400);
  });

  it('refuses a new order while a publish to Instagram is under way', async () => {
    const { call, posts } = setup();
    const order = (await photosOf(await call('GET', '/posts/ready')))
      .map((p) => p.id)
      .reverse();
    const under = {
      children: ['c1'],
      container: null,
      media: null,
      permalink: null,
    };
    await posts.setInstagram('ready', under);
    const res = await call('PATCH', '/posts/ready/photos', { order });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/publish/);
    // A finished publish does not stop a new order: the site uses it.
    await posts.setInstagram('ready', { ...under, media: 'm1' });
    expect((await call('PATCH', '/posts/ready/photos', { order })).status).toBe(
      200,
    );
  });

  it('changes the caption of a photo, and clears it with an empty one', async () => {
    const { call } = setup();
    const [first] = await photosOf(await call('GET', '/posts/ready'));
    const set = await photosOf(
      await call('PATCH', `/posts/ready/photos/${first!.id}`, {
        caption: 'Latte art',
      }),
    );
    expect(set[0]!.caption).toBe('Latte art');
    const cleared = await photosOf(
      await call('PATCH', `/posts/ready/photos/${first!.id}`, {
        caption: '  ',
      }),
    );
    expect(cleared[0]!.caption).toBeNull();
    expect(
      (await call('PATCH', '/posts/ready/photos/nope', { caption: 'x' }))
        .status,
    ).toBe(404);
  });

  it('deletes a photo and its Blob file', async () => {
    const { call, files } = setup();
    const url = `${BLOB}/posts/ready/gone.jpg`;
    const added = await photosOf(
      await call('POST', '/posts/ready/photos', { url, width: 1, height: 1 }),
    );
    const gone = added[2]!;
    const res = await call('DELETE', `/posts/ready/photos/${gone.id}`);
    expect(res.status).toBe(200);
    expect((await photosOf(res)).map((p) => p.id)).toEqual(
      added.slice(0, 2).map((p) => p.id),
    );
    expect(files.remove).toHaveBeenCalledWith(url);
    expect(
      (await call('DELETE', `/posts/ready/photos/${gone.id}`)).status,
    ).toBe(404);
  });

  it('keeps a photo file that is not in the Blob store when it deletes the photo', async () => {
    const { call, files } = setup();
    const added = await photosOf(
      await call('POST', '/posts/ready/photos', {
        url: `${BLOB}/posts/ready/z.jpg`,
        width: 1,
        height: 1,
      }),
    );
    files.remove.mockClear();
    // The fixture photos of "ig" are on blob.example: not the store of the studio.
    const [igPhoto] = await photosOf(await call('GET', '/posts/ig'));
    await call('DELETE', `/posts/ig/photos/${igPhoto!.id}`);
    expect(files.remove).not.toHaveBeenCalled();
    await call('DELETE', `/posts/ready/photos/${added[2]!.id}`);
    expect(files.remove).toHaveBeenCalledWith(`${BLOB}/posts/ready/z.jpg`);
  });
});

describe('the photos of a post in a bucket', () => {
  const SITE = 'https://worldcoffeetour.com/photos';
  const bucket = () => {
    const upload = vi.fn((pathname: string, _kind: string, type: string) =>
      Promise.resolve({
        url: 'https://bucket.example/',
        fields: { key: `${pathname}-k`, 'Content-Type': type },
        file: `${SITE}/${pathname}-k`,
      }),
    );
    const signedUrl = vi.fn((key: string) =>
      Promise.resolve(`https://bucket.example/${key}?X-Amz-Signature=s`),
    );
    return { base: SITE, upload, signedUrl };
  };

  it('signs a form upload of one file under the folder of the post', async () => {
    const store = bucket();
    const { call } = setup(store);
    const res = await call('POST', '/posts/ready/photos/upload', {
      pathname: 'posts/ready/cup.jpg',
      kind: 'photo',
      type: 'image/jpeg',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: 'https://bucket.example/',
      fields: { key: 'posts/ready/cup.jpg-k', 'Content-Type': 'image/jpeg' },
      file: `${SITE}/posts/ready/cup.jpg-k`,
    });
    expect(store.upload).toHaveBeenCalledWith(
      'posts/ready/cup.jpg',
      'photo',
      'image/jpeg',
    );
  });

  it('refuses an upload to another folder, of another type, or for an unknown post', async () => {
    const store = bucket();
    const { call } = setup(store);
    const ask = (id: string, pathname: string, kind: string, type: string) =>
      call('POST', `/posts/${id}/photos/upload`, { pathname, kind, type });
    expect(
      (await ask('ready', 'posts/ig/cup.jpg', 'photo', 'image/jpeg')).status,
    ).toBe(400);
    expect(
      (await ask('ready', 'posts/ready/../x.jpg', 'photo', 'image/jpeg'))
        .status,
    ).toBe(400);
    expect(
      (await ask('ready', 'posts/ready/a.html', 'photo', 'text/html')).status,
    ).toBe(400);
    expect(
      (await ask('ready', 'posts/ready/a.mp4', 'photo', 'video/mp4')).status,
    ).toBe(400);
    expect(
      (await ask('ready', 'posts/ready/a.mp4', 'video', 'video/mp4')).status,
    ).toBe(200);
    expect(
      (await ask('nope', 'posts/nope/cup.jpg', 'photo', 'image/jpeg')).status,
    ).toBe(404);
    expect(store.upload).toHaveBeenCalledTimes(1);
  });

  it('tells the browser to use the Blob client when the store is Blob', async () => {
    const { call } = setup();
    const res = await call('POST', '/posts/ready/photos/upload', {
      pathname: 'posts/ready/cup.jpg',
      kind: 'photo',
      type: 'image/jpeg',
    });
    expect(res.status).toBe(409);
  });

  it('records a photo in the bucket folder of the post', async () => {
    const { call } = setup(bucket());
    const res = await call('POST', '/posts/ready/photos', {
      url: `${SITE}/posts/ready/cup-k.jpg`,
      width: 10,
      height: 10,
    });
    expect(res.status).toBe(201);
  });

  it('redirects a photo URL to a signed read of the bucket, which the browser keeps for an hour', async () => {
    const store = bucket();
    const { app } = setup(store);
    const res = await app.request('/photos/posts/ready/cup-k.jpg');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(
      'https://bucket.example/posts/ready/cup-k.jpg?X-Amz-Signature=s',
    );
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(store.signedUrl).toHaveBeenCalledWith('posts/ready/cup-k.jpg');
  });

  it('redirects the photos of the first import too, with any letters in the slug', async () => {
    const store = bucket();
    const { app } = setup(store);
    const res = await app.request('/photos/photos/caf%C3%A9-x/1.jpg');
    expect(res.status).toBe(302);
    expect(store.signedUrl).toHaveBeenCalledWith('photos/café-x/1.jpg');
  });

  it('gives no photo for a key outside the posts, or with no bucket', async () => {
    const { app } = setup(bucket());
    expect((await app.request('/photos/secret.txt')).status).toBe(404);
    expect((await app.request('/photos/posts/../secret.txt')).status).toBe(404);
    expect(
      (await setup().app.request('/photos/posts/ready/cup-k.jpg')).status,
    ).toBe(404);
  });
});

describe('blobHost', () => {
  it('reads the store of a read-write token', () => {
    expect(blobHost('vercel_blob_rw_AbC123xyz_secretPart')).toBe(
      'abc123xyz.public.blob.vercel-storage.com',
    );
  });
});
