import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import { memoryStore } from './community-store';
import { memoryPosts } from './posts-store';
import type { SyncResult } from './ig-sync';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
  CRON_SECRET: 'cron-secret-for-tests',
};

const done: SyncResult = {
  checked: 3,
  added: [{ id: 'p1', slug: '2026-12-01-cafe-ojo', title: 'Cafe Ojo' }],
  failed: [],
  more: false,
};

function setup(instagram?: () => Promise<SyncResult>) {
  const render = vi.fn<Render>((request) =>
    Promise.resolve({
      status: 200,
      head: '',
      body: '',
      headers: {},
      state: { url: request.url, props: request.props },
    }),
  );
  const loadTour = vi.fn(() => Promise.resolve([]));
  const app = createServer({
    render,
    env,
    repo: { loadTour },
    store: memoryStore(),
    posts: memoryPosts([]),
    ...(instagram ? { instagram } : {}),
  });
  return { app, loadTour };
}

describe('GET /api/cron/instagram', () => {
  it('needs the cron secret', async () => {
    const run = vi.fn(() => Promise.resolve(done));
    const { app } = setup(run);
    expect((await app.request('/api/cron/instagram')).status).toBe(401);
    const wrong = await app.request('/api/cron/instagram', {
      headers: { authorization: 'Bearer nope' },
    });
    expect(wrong.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs the sync with the secret', async () => {
    const run = vi.fn(() => Promise.resolve(done));
    const { app } = setup(run);
    const res = await app.request('/api/cron/instagram', {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(done);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('says that Instagram is not set up', async () => {
    const res = await setup().app.request('/api/cron/instagram', {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    expect(res.status).toBe(503);
  });
});

describe('POST /studio/api/instagram/sync', () => {
  it('runs the sync for the studio button', async () => {
    const run = vi.fn(() => Promise.resolve(done));
    const res = await setup(run).app.request('/studio/api/instagram/sync', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(done);
  });

  it('needs a studio session or the token', async () => {
    const run = vi.fn(() => Promise.resolve(done));
    const res = await setup(run).app.request('/studio/api/instagram/sync', {
      method: 'POST',
    });
    expect(res.status).not.toBe(200);
    expect(run).not.toHaveBeenCalled();
  });

  it('gives the error of a failed sync', async () => {
    const run = vi.fn(() =>
      Promise.reject(new Error('Composio answered 401: bad key')),
    );
    const res = await setup(run).app.request('/studio/api/instagram/sync', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: 'Composio answered 401: bad key',
    });
  });
});

describe('GET /api/cron/publish', () => {
  it('needs the cron secret', async () => {
    const { app } = setup();
    expect((await app.request('/api/cron/publish')).status).toBe(401);
  });

  it('is for the cron only: the studio token and a studio session do not run it', async () => {
    const { app } = setup();
    const token = await app.request('/api/cron/publish', {
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(token.status).toBe(401);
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
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]!;
    expect(cookie).toMatch(/^wct_studio=/);
    const session = await app.request('/api/cron/publish', {
      headers: { cookie },
    });
    expect(session.status).toBe(401);
  });

  it('says that Instagram is not set up', async () => {
    const res = await setup().app.request('/api/cron/publish', {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    expect(res.status).toBe(503);
  });
});
