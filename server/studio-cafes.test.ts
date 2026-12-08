import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { memoryPosts, type PostRow } from './posts-store';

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

function setup() {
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
  const app = createServer({
    render,
    env,
    repo,
    store: memoryStore(),
    posts,
    assets: { scripts: ['/islands/client.js'] },
  });
  const call = (method: string, path: string, body?: unknown) =>
    app.request(`/studio/api${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { app, call, loadTour };
}

type Cafe = {
  id: string;
  name: string;
  city: string | null;
  continent?: string;
  lat?: number;
  lng?: number;
  pinned: boolean;
};
const json = async <T>(res: Response) => (await res.json()) as T;

const toronto = {
  name: 'Cafe Ojo',
  city: 'Toronto',
  country: 'Canada',
  continent: 'North America',
  lat: 43.65,
  lng: -79.4,
};

describe('the cafes of the studio', () => {
  it('finds a cafe by its name or city, with its pin state', async () => {
    const res = await setup().call('GET', '/cafes?q=valpa');
    expect(res.status).toBe(200);
    const { cafes } = await json<{ cafes: Cafe[] }>(res);
    expect(cafes).toEqual([
      expect.objectContaining({
        name: 'WIP Coffee',
        city: 'Valparaíso',
        pinned: true,
      }),
    ]);
  });

  it('gives 25 cafes for the picker, and more for the list with a limit', async () => {
    const { call } = setup();
    for (let i = 0; i < 30; i++)
      await call('POST', '/cafes', { ...toronto, name: `Cafe ${i}` });
    const picker = await json<{ cafes: Cafe[] }>(await call('GET', '/cafes'));
    expect(picker.cafes).toHaveLength(25);
    const list = await json<{ cafes: Cafe[] }>(
      await call('GET', '/cafes?limit=1000'),
    );
    expect(list.cafes).toHaveLength(32);
    const capped = await json<{ cafes: Cafe[] }>(
      await call('GET', '/cafes?limit=5000'),
    );
    expect(capped.cafes).toHaveLength(32);
  });

  it('makes a cafe, and refuses a bad continent or a second cafe of the same name and city', async () => {
    const { call } = setup();
    const res = await call('POST', '/cafes', toronto);
    expect(res.status).toBe(201);
    const { cafe } = await json<{ cafe: Cafe }>(res);
    expect(cafe).toMatchObject({ ...toronto, pinned: true });

    const bad = await call('POST', '/cafes', {
      ...toronto,
      name: 'Other',
      continent: 'Americas',
    });
    expect(bad.status).toBe(400);
    expect(
      (await json<{ errors: { path: string }[] }>(bad)).errors[0]?.path,
    ).toBe('/continent');

    expect((await call('POST', '/cafes', toronto)).status).toBe(409);
  });

  it('saves all the fields of a cafe: a field that the form leaves out is cleared', async () => {
    const { call } = setup();
    const { cafe } = await json<{ cafe: Cafe }>(
      await call('POST', '/cafes', toronto),
    );
    const noPin = {
      name: toronto.name,
      city: 'Toronto',
      country: 'Canada',
      continent: 'North America',
    };
    const res = await call('PUT', `/cafes/${cafe.id}`, {
      ...noPin,
      address: '1 Queen St W',
    });
    expect(res.status).toBe(200);
    const saved = (await json<{ cafe: Cafe }>(res)).cafe;
    expect(saved).toMatchObject({ address: '1 Queen St W', pinned: false });
    expect(saved.lat).toBeUndefined();
    expect((await call('PUT', '/cafes/nope', toronto)).status).toBe(404);
  });

  it('gives a post a cafe, and the post no longer needs one when the cafe is on the map', async () => {
    const { call } = setup();
    const { cafe } = await json<{ cafe: Cafe }>(
      await call('POST', '/cafes', toronto),
    );
    const res = await call('PUT', '/posts/ig/cafe', { cafe_id: cafe.id });
    expect(res.status).toBe(200);
    const { post } = await json<{ post: { cafe: Cafe; needs: string[] } }>(res);
    expect(post.cafe).toMatchObject({
      id: cafe.id,
      name: 'Cafe Ojo',
      pinned: true,
    });
    expect(post.needs).not.toContain('cafe');

    const cleared = await json<{ post: { cafe: null; needs: string[] } }>(
      await call('PUT', '/posts/ig/cafe', { cafe_id: null }),
    );
    expect(cleared.post.cafe).toBeNull();
    expect(cleared.post.needs).toContain('cafe');
  });

  it('refuses a cafe that does not exist, and a post that does not exist', async () => {
    const { call } = setup();
    expect(
      (await call('PUT', '/posts/ig/cafe', { cafe_id: 'nope' })).status,
    ).toBe(400);
    expect(
      (await call('PUT', '/posts/nope/cafe', { cafe_id: null })).status,
    ).toBe(404);
  });
});
