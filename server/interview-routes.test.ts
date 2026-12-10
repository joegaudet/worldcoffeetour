// The Interviewer in the WCT server: its token route in the studio API, and the Foreman routes
// at /studio/foreman behind the studio sign-in.
import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { memoryPosts } from './posts-store';
import { createInterviewer } from './interviewer';
import { FOREMAN_BASE, interviewRoom } from '../studio/interview-types';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const ORIGIN = 'http://localhost';

async function setup({ withInterviewer = true } = {}) {
  const render = vi.fn<Render>(() =>
    Promise.resolve({
      status: 200,
      head: '',
      body: '',
      headers: {},
      state: { url: '/', props: {} },
    }),
  );
  const repo = { loadTour: () => Promise.resolve([]) } as unknown as Repo;
  const posts = memoryPosts([
    {
      id: 'p',
      slug: 'p',
      title: 'Pace Coffee',
      caption: '',
      status: 'draft',
      rating: null,
      visited: '2026-12-08',
      cafe: null,
      city: null,
      country: null,
      photos: 1,
      cover: null,
      hasStory: false,
      pinned: false,
    },
  ]);
  const interviewer = createInterviewer({
    posts,
    provider: {
      name: 'none',
      stream: () => {
        throw new Error('No model in this test.');
      },
    },
    secret: env.STUDIO_SESSION_SECRET,
    readPhoto: () => Promise.resolve(null),
  });
  const app = createServer({
    render,
    env,
    repo,
    store: memoryStore(),
    posts,
    ...(withInterviewer ? { interviewer } : {}),
  });
  const signedIn = await app.request('/studio/login', {
    method: 'POST',
    body: new URLSearchParams({
      username: 'joe',
      password: env.STUDIO_PASSWORD,
    }),
    headers: {
      origin: ORIGIN,
      'content-type': 'application/x-www-form-urlencoded',
    },
  });
  const cookie = (signedIn.headers.get('set-cookie') ?? '').split(';')[0]!;
  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { cookie, origin: ORIGIN, ...init.headers },
    });
  return { app, request };
}

describe('the Interviewer in the studio', () => {
  it('gives the session and a token of a draft to a user who can change it', async () => {
    const { request } = await setup();
    const res = await request('/studio/api/posts/p/interview', {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      session: interviewRoom('p'),
      agent: 'interviewer',
      token: expect.any(String) as string,
      interview: { likes: [], asked: 0 },
    });
  });

  it('answers 404 for no such post, and 503 with no Interviewer', async () => {
    const { request } = await setup();
    expect(
      (await request('/studio/api/posts/nope/interview', { method: 'POST' }))
        .status,
    ).toBe(404);
    const without = await setup({ withInterviewer: false });
    expect(
      (
        await without.request('/studio/api/posts/p/interview', {
          method: 'POST',
        })
      ).status,
    ).toBe(503);
  });

  it('serves the Foreman API at FOREMAN_BASE, with the token', async () => {
    const { request } = await setup();
    const { token, user } = (await (
      await request('/studio/api/posts/p/interview', { method: 'POST' })
    ).json()) as { token: string; user: string };
    expect((await request(`${FOREMAN_BASE}/version`)).status).toBe(200);
    const whoami = await request(`${FOREMAN_BASE}/whoami`, {
      headers: { authorization: `Bearer ${token}`, 'foreman-version': '1' },
    });
    expect(whoami.status).toBe(200);
    expect(JSON.stringify(await whoami.json())).toContain(user);
    const session = await request(
      `${FOREMAN_BASE}/sessions/${interviewRoom('p')}`,
      { headers: { authorization: `Bearer ${token}`, 'foreman-version': '1' } },
    );
    expect(session.status).toBe(200);
  });

  it('keeps the Foreman routes behind the studio sign-in', async () => {
    const { app } = await setup();
    expect(
      (await app.request(`${FOREMAN_BASE}/whoami`, { method: 'POST' })).status,
    ).toBe(401);
  });

  it('keeps the studio API and pages as they are', async () => {
    const { request } = await setup();
    expect((await request('/studio/api/posts/p')).status).toBe(200);
    expect((await request('/studio/posts')).status).toBe(200);
  });
});
