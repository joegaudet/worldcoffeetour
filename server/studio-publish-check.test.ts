import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createAuthz, memoryEngine } from '@benchdog-ts/authz';
import { createServer } from './app';
import { memoryStore } from './community-store';
import { memoryPosts } from './posts-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};

describe('the status route', () => {
  it('checks publish for a publish, and update for the other changes', async () => {
    // A policy where the token can update a post but not publish it.
    const authz = createAuthz({
      engine: memoryEngine({
        roles: { service: { permissions: ['post.read', 'post.update'] } },
        rules: [],
      }),
    });
    const posts = memoryPosts([
      {
        id: 'p',
        slug: 'p',
        title: 'Kafé',
        caption: '',
        status: 'draft',
        rating: '5',
        visited: '2026-01-02',
        cafe: 'Kafé',
        city: 'Oslo',
        country: 'Norway',
        photos: 0,
        cover: null,
        hasStory: false,
        pinned: true,
      },
    ]);
    const app = createServer({
      render: vi.fn<Render>(),
      env,
      repo: { loadTour: () => Promise.resolve([]) },
      store: memoryStore(),
      posts,
      authz,
    });
    const status = (to: string) =>
      app.request('/studio/api/posts/p/status', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.STUDIO_API_TOKEN}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ to }),
      });
    const res = await status('published');
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'forbidden' });
    expect((await posts.get('p'))?.status).toBe('draft');
    const edit = await app.request('/studio/api/posts/p', {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${env.STUDIO_API_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title: 'Kafé Oslo' }),
    });
    expect(edit.status).toBe(200);
  });
});
