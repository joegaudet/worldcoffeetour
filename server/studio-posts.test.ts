import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { memoryPosts, needsOf, type PostRow } from './posts-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const bearer = { authorization: `Bearer ${env.STUDIO_API_TOKEN}` };

const post = (over: Partial<PostRow>): PostRow => ({
  id: 'p',
  slug: 'p',
  title: 'WIP Coffee',
  caption: 'A good cup',
  status: 'published',
  rating: '5',
  visited: '2025-08-29',
  cafe: 'WIP Coffee',
  city: 'Valparaíso',
  country: 'Chile',
  photos: 1,
  cover: 'https://blob.example/wip.jpg',
  hasStory: false,
  pinned: true,
  ...over,
});

const ROWS = [
  post({ id: 'a', slug: 'a', visited: '2025-08-29' }),
  post({
    id: 'b',
    slug: 'b',
    status: 'draft',
    title: 'Fitting that the first stop on the  in Valpo happened to be',
    caption:
      'Fitting that the first stop on the #worldcoffeetour in Valpo happened to be in an alley',
    rating: null,
    cafe: null,
    city: null,
    country: null,
    visited: '2025-09-12',
    photos: 7,
  }),
];

function setup(rows = ROWS) {
  const render = vi.fn<Render>();
  const repo = { loadTour: () => Promise.resolve([]) } as unknown as Repo;
  const app = createServer({
    render,
    env,
    repo,
    store: memoryStore(),
    posts: memoryPosts(rows),
    assets: { styles: ['/app.css'], scripts: ['/islands/client.js'] },
  });
  return { app, render };
}

describe('needsOf', () => {
  it('names what a draft from Instagram misses before it can go on the globe', () => {
    expect(needsOf(ROWS[1]!)).toEqual(['title', 'cafe', 'rating']);
  });

  it('asks for the cafe while the cafe has no pin on the map, as the drafts from Instagram', () => {
    expect(
      needsOf(
        post({ cafe: 'Cup of joe at analog', city: null, pinned: false }),
      ),
    ).toEqual(['cafe']);
  });

  it('asks only for the story when a published post has none', () => {
    expect(needsOf(ROWS[0]!)).toEqual(['story']);
    expect(needsOf(post({ hasStory: true }))).toEqual([]);
  });
});

describe('GET /studio/api/posts', () => {
  it('needs the sign-in', async () => {
    const res = await setup().app.request('/studio/api/posts');
    expect(res.status).toBe(302);
  });

  it('lists all posts, newest visit first, with what each needs and the count of each status', async () => {
    const res = await setup().app.request('/studio/api/posts', {
      headers: bearer,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as {
      posts: (PostRow & { needs: string[] })[];
      counts: unknown;
    };
    expect(body.posts.map((p) => [p.slug, p.needs])).toEqual([
      ['b', ['title', 'cafe', 'rating']],
      ['a', ['story']],
    ]);
    expect(body.counts).toEqual({
      all: 2,
      draft: 1,
      published: 1,
      archived: 0,
    });
  });

  it('filters by status, and keeps the counts of all posts', async () => {
    const res = await setup().app.request('/studio/api/posts?status=draft', {
      headers: bearer,
    });
    const body = (await res.json()) as {
      posts: PostRow[];
      counts: { all: number };
    };
    expect(body.posts.map((p) => p.slug)).toEqual(['b']);
    expect(body.counts.all).toBe(2);
  });

  it('finds posts by words of the title, the caption or the city', async () => {
    const find = async (q: string) =>
      (
        (await (
          await setup().app.request(
            `/studio/api/posts?q=${encodeURIComponent(q)}`,
            { headers: bearer },
          )
        ).json()) as { posts: PostRow[] }
      ).posts.map((p) => p.slug);
    expect(await find('valpo')).toEqual(['b']);
    expect(await find('valparaíso')).toEqual(['a']);
    expect(await find('nothing like this')).toEqual([]);
  });

  it('refuses a status that does not exist', async () => {
    const res = await setup().app.request('/studio/api/posts?status=deleted', {
      headers: bearer,
    });
    expect(res.status).toBe(400);
  });
});

describe('the studio page', () => {
  it('is a page shell for the Ember app, with no server render and no tour data', async () => {
    const { app, render } = setup();
    const res = await app.request('/studio', { headers: bearer });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const html = await res.text();
    expect(html).toContain(
      '<script type="module" src="/islands/client.js"></script>',
    );
    expect(html).toContain('<link rel="stylesheet" href="/app.css">');
    expect(html).not.toContain('veneer-state');
    expect(render).not.toHaveBeenCalled();
  });

  it('serves the same shell for the deeper studio pages of the app', async () => {
    const res = await setup().app.request('/studio/posts/b', {
      headers: bearer,
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('/islands/client.js');
  });

  it('serves the comments page as the studio app, and keeps the passkeys page for users only', async () => {
    const comments = await setup().app.request('/studio/comments', {
      headers: bearer,
    });
    expect(await comments.text()).toContain('/islands/client.js');
    // The bearer token has no user, so it has no passkeys (server/passkeys.test.ts signs in).
    const passkeys = await setup().app.request('/studio/passkeys', {
      headers: bearer,
    });
    expect(passkeys.status).toBe(403);
  });
});
