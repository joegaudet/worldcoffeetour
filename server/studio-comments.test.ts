import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import { memoryStore } from './community-store';
import { memoryPosts } from './posts-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
  CRON_SECRET: 'cron-secret-for-tests',
};

async function setup() {
  const render = vi.fn<Render>((request) =>
    Promise.resolve({
      status: 200,
      head: '',
      body: '',
      headers: {},
      state: { url: request.url, props: request.props },
    }),
  );
  const store = memoryStore({
    posts: [{ id: 'p1', slug: 'le-k', title: 'Le K', status: 'published' }],
  });
  const pending = await store.addComment({
    postId: 'p1',
    name: 'Ana',
    body: 'Great cortado',
  });
  const approved = await store.addComment({
    postId: 'p1',
    name: 'Bo',
    body: 'Old and good',
  });
  await store.setCommentState(approved.id, 'approved');
  await store.addSuggestion({
    name: 'Kafé',
    city: 'Oslo',
    order: 'cortado',
    ipHash: 'h',
  });
  const app = createServer({
    render,
    env,
    repo: { loadTour: vi.fn(() => Promise.resolve([])) },
    store,
    posts: memoryPosts([]),
  });
  // The moderation needs a user with the comment rights (Joe), not the bearer token.
  const login = await app.request('/studio/login', {
    method: 'POST',
    body: new URLSearchParams({
      username: 'joe',
      password: env.STUDIO_PASSWORD,
    }),
    headers: {
      origin: 'http://localhost',
      'content-type': 'application/x-www-form-urlencoded',
    },
  });
  const auth = {
    cookie: (login.headers.get('set-cookie') ?? '').split(';')[0]!,
    origin: 'http://localhost',
  };
  const patch = (id: string, body: unknown) =>
    app.request(`/studio/api/comments/${id}`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { app, store, pending, approved, patch, auth };
}

describe('GET /studio/api/comments', () => {
  it('gives the pending and approved comments and the suggestions', async () => {
    const { app, auth } = await setup();
    const res = await app.request('/studio/api/comments', { headers: auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      pending: [
        {
          name: 'Ana',
          body: 'Great cortado',
          postSlug: 'le-k',
          postTitle: 'Le K',
        },
      ],
      approved: [{ name: 'Bo', body: 'Old and good' }],
      suggestions: [{ name: 'Kafé', city: 'Oslo', order: 'cortado' }],
    });
  });

  it('gives the count that waits for review, for the sidebar badge', async () => {
    const { app, auth } = await setup();
    const res = await app.request('/studio/api/comments/count', {
      headers: auth,
    });
    expect(await res.json()).toEqual({ pending: 1 });
  });

  it('needs a studio session or the token', async () => {
    const { app, auth } = await setup();
    const res = await app.request('/studio/api/comments');
    expect(res.status).not.toBe(200);
  });
});

describe('PATCH /studio/api/comments/:id', () => {
  it('approves a pending comment, and the stop shows it', async () => {
    const { app, pending, patch } = await setup();
    const res = await patch(pending.id, { state: 'approved' });
    expect(res.status).toBe(200);
    const shown = await app.request('/api/comments/le-k');
    expect(
      ((await shown.json()) as { comments: { name: string }[] }).comments
        .map((c) => c.name)
        .sort(),
    ).toEqual(['Ana', 'Bo']);
  });

  it('removes a comment', async () => {
    const { app, approved, patch } = await setup();
    expect((await patch(approved.id, { state: 'removed' })).status).toBe(200);
    const shown = await app.request('/api/comments/le-k');
    expect(await shown.json()).toEqual({ comments: [] });
  });

  it('refuses an unknown state, and answers 404 for an unknown comment', async () => {
    const { pending, patch } = await setup();
    expect((await patch(pending.id, { state: 'deleted' })).status).toBe(400);
    expect(
      (
        await patch('00000000-0000-4000-8000-000000000000', {
          state: 'approved',
        })
      ).status,
    ).toBe(404);
  });
});
