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

type Detail = {
  id: string;
  slug: string;
  status: string;
  title: string;
  story: string | null;
  rating: string | null;
  visited_on: string;
  published_at: string | null;
  tasting: Record<string, string> | null;
  cafe: { name: string; city: string | null; pinned: boolean } | null;
  needs: string[];
};
const detail = async (res: Response) =>
  ((await res.json()) as { post: Detail }).post;

describe('GET /studio/api/posts/:id', () => {
  it('gives the fields of the form, the cafe and what the post needs', async () => {
    const res = await setup().call('GET', '/posts/ig');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const post = await detail(res);
    expect(post).toMatchObject({
      id: 'ig',
      slug: 'ig-dgl8',
      status: 'draft',
      visited_on: '2025-08-29',
      story: null,
      cafe: { name: 'Fitting that the first stop', city: null, pinned: false },
      needs: ['title', 'cafe', 'rating'],
    });
  });

  it('answers 404 for a post that does not exist', async () => {
    expect((await setup().call('GET', '/posts/nope')).status).toBe(404);
  });
});

describe('POST /studio/api/posts (the review skill)', () => {
  const draft = {
    title: 'Cafe Ojo',
    slug: '2026-12-01-cafe-ojo',
    visited_on: '2026-12-01',
    rating: '5+',
    caption: 'Best cortado in town #worldcoffeetour',
    story: '## The cup\n\nA **bright** cortado.',
    tasting: { drink: 'Cortado', beans: 'Huila, Colombia' },
    cafe: {
      name: 'Cafe Ojo',
      city: 'Toronto',
      country: 'Canada',
      continent: 'North America',
      lat: 43.65,
      lng: -79.4,
    },
  };

  it('makes a draft with its cafe, and keeps the story as Markdown', async () => {
    const { call } = setup();
    const res = await call('POST', '/posts', draft);
    expect(res.status).toBe(201);
    const post = await detail(res);
    expect(post).toMatchObject({
      status: 'draft',
      slug: '2026-12-01-cafe-ojo',
      story: '## The cup\n\nA **bright** cortado.',
      tasting: { drink: 'Cortado', beans: 'Huila, Colombia' },
      cafe: { name: 'Cafe Ojo', city: 'Toronto', pinned: true },
      needs: [],
    });
    expect(await detail(await call('GET', `/posts/${post.id}`))).toEqual(post);
  });

  it('asks for the cafe while the cafe has no continent, city or country, and does not publish it', async () => {
    const { call } = setup();
    const noContinent = {
      name: 'Cafe Ojo',
      city: 'Toronto',
      country: 'Canada',
      lat: 43.65,
      lng: -79.4,
    };
    const post = await detail(
      await call('POST', '/posts', {
        ...draft,
        slug: '2026-12-01-cafe-ojo-2',
        cafe: noContinent,
      }),
    );
    expect(post.needs).toEqual(['cafe']);
    expect(
      (await call('POST', `/posts/${post.id}/status`, { to: 'published' }))
        .status,
    ).toBe(422);
  });

  it('refuses a post that does not match the schema, and names each bad field', async () => {
    const res = await setup().call('POST', '/posts', {
      ...draft,
      slug: 'Not A Slug',
      rating: '6',
    });
    expect(res.status).toBe(400);
    const { errors } = (await res.json()) as { errors: { path: string }[] };
    expect(errors.map((e) => e.path).sort()).toEqual(['/rating', '/slug']);
  });

  it('refuses a field that is not in the schema, as a status', async () => {
    const res = await setup().call('POST', '/posts', {
      ...draft,
      status: 'published',
    });
    expect(res.status).toBe(400);
  });

  it('refuses a slug that another post has', async () => {
    const res = await setup().call('POST', '/posts', {
      ...draft,
      slug: '2025-08-29-wip-coffee',
    });
    expect(res.status).toBe(409);
  });
});

describe('PATCH /studio/api/posts/:id', () => {
  it('changes the fields that it gets and keeps the others', async () => {
    const { call } = setup();
    const res = await call('PATCH', '/posts/ig', {
      title: 'Cafe del Callejón',
      rating: '4',
      story: 'In an alley, *of course*.',
    });
    expect(res.status).toBe(200);
    expect(await detail(res)).toMatchObject({
      title: 'Cafe del Callejón',
      rating: '4',
      story: 'In an alley, *of course*.',
      slug: 'ig-dgl8',
      needs: ['cafe'],
    });
  });

  it('refuses a change that breaks the schema', async () => {
    const res = await setup().call('PATCH', '/posts/ig', { title: '' });
    expect(res.status).toBe(400);
  });

  it('answers 404 for a post that does not exist', async () => {
    expect(
      (await setup().call('PATCH', '/posts/nope', { title: 'x' })).status,
    ).toBe(404);
  });

  it('keeps the slug of a post after its first publish', async () => {
    const { call } = setup();
    expect(
      (await call('POST', '/posts/ready/status', { to: 'published' })).status,
    ).toBe(200);
    const res = await call('PATCH', '/posts/ready', { slug: 'new-slug' });
    expect(res.status).toBe(409);
    expect(
      (await call('PATCH', '/posts/ready', { slug: '2025-08-29-wip-coffee' }))
        .status,
    ).toBe(200);
  });
});

describe('POST /studio/api/posts/:id/status', () => {
  it('publishes a complete draft, records the date, and loads the tour again', async () => {
    const { app, call, loadTour } = setup();
    await app.request('/');
    expect(loadTour).toHaveBeenCalledTimes(1);
    const res = await call('POST', '/posts/ready/status', { to: 'published' });
    expect(res.status).toBe(200);
    const post = await detail(res);
    expect(post.status).toBe('published');
    expect(post.published_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await app.request('/');
    expect(loadTour).toHaveBeenCalledTimes(2);
  });

  it('does not publish a draft that misses a title, a pinned cafe or a rating', async () => {
    const res = await setup().call('POST', '/posts/ig/status', {
      to: 'published',
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: 'The post needs more before it can be published.',
      needs: ['title', 'cafe', 'rating'],
    });
  });

  it('allows draft → published → archived → draft, and published → draft', async () => {
    const { call } = setup();
    const to = async (status: string) =>
      (await call('POST', '/posts/ready/status', { to: status })).status;
    expect(await to('published')).toBe(200);
    expect(await to('draft')).toBe(200);
    expect(await to('published')).toBe(200);
    expect(await to('archived')).toBe(200);
    expect(await to('draft')).toBe(200);
  });

  it('refuses a change that the workflow does not have', async () => {
    const { call } = setup();
    expect(
      (await call('POST', '/posts/ready/status', { to: 'archived' })).status,
    ).toBe(409);
    expect(
      (await call('POST', '/posts/ready/status', { to: 'draft' })).status,
    ).toBe(409);
    expect(
      (await call('POST', '/posts/ready/status', { to: 'deleted' })).status,
    ).toBe(400);
    expect(
      (await call('POST', '/posts/nope/status', { to: 'published' })).status,
    ).toBe(404);
  });
});
