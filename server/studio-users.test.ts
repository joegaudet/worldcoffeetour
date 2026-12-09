import { describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { memoryPosts, type PostRow } from './posts-store';
import { hashPassword, memoryUsers } from './users-store';
import type { Role } from './studio-policy';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const ORIGIN = 'http://localhost';
const PASSWORD = 'a password of the team';

const row = (over: Partial<PostRow>): PostRow => ({
  id: 'p',
  slug: 'p',
  title: 'WIP Coffee',
  caption: 'A good cup',
  status: 'draft',
  rating: '5',
  visited: '2025-08-29',
  cafe: null,
  city: null,
  country: null,
  photos: 0,
  cover: null,
  hasStory: false,
  pinned: false,
  ...over,
});

async function setup() {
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
  const users = memoryUsers();
  const add = async (username: string, role: Role) =>
    users.add({
      username,
      name: null,
      role,
      passwordHash: await hashPassword(PASSWORD),
    });
  const store = memoryStore({
    posts: [{ id: 'p', slug: 'p', title: 'P', status: 'published' }],
  });
  const posts = memoryPosts([
    row({ id: 'unassigned-draft', slug: 'unassigned-draft', source: 'sync' }),
    row({
      id: 'unassigned-live',
      slug: 'unassigned-live',
      status: 'published',
      source: 'sync',
    }),
  ]);
  const app = createServer({ render, env, repo, store, posts, users });

  const signIn = async (username: string, password = PASSWORD) => {
    const res = await app.request('/studio/login', {
      method: 'POST',
      body: new URLSearchParams({ username, password }),
      headers: {
        origin: ORIGIN,
        'content-type': 'application/x-www-form-urlencoded',
      },
    });
    return (res.headers.get('set-cookie') ?? '').split(';')[0]!;
  };
  /** A JSON call of the studio app, with the session of a user. */
  const call = (cookie: string, method: string, path: string, body?: unknown) =>
    app.request(`/studio/api${path}`, {
      method,
      headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const joe = await signIn('joe', env.STUDIO_PASSWORD);
  return { app, users, add, store, posts, signIn, call, joe };
}

const draft = (slug: string) => ({
  title: 'Kafé',
  slug,
  visited_on: '2026-01-02',
});

describe('studio users', () => {
  it('signs in a user with the password that the owner gave, and whoami tells who it is', async () => {
    const { add, signIn, call } = await setup();
    await add('ana', 'editor');
    expect(await signIn('ana', 'not the password')).toBe('');
    const ana = await signIn('ana');
    expect(ana).toMatch(/^wct_studio=/);
    const res = await call(ana, 'GET', '/whoami');
    expect(await res.json()).toMatchObject({
      user: { username: 'ana', role: 'editor' },
    });
  });

  it('keeps the password of Joe in STUDIO_PASSWORD, for Joe only', async () => {
    const { add, signIn } = await setup();
    await add('bo', 'moderator');
    expect(await signIn('joe', env.STUDIO_PASSWORD)).toMatch(/^wct_studio=/);
    expect(await signIn('bo', env.STUDIO_PASSWORD)).toBe('');
  });

  it('ends the session of a user that the owner removes', async () => {
    const { add, signIn, call, joe, app } = await setup();
    const bo = await add('bo', 'moderator');
    const cookie = await signIn('bo');
    expect((await call(joe, 'DELETE', `/users/${bo.id}`)).status).toBe(200);
    const res = await app.request('/studio/comments', { headers: { cookie } });
    expect(res.status).toBe(302);
  });

  it('lets the owner list and add users and set a role', async () => {
    const { call, joe } = await setup();
    const added = await call(joe, 'POST', '/users', {
      username: 'Ana',
      name: 'Ana',
      role: 'editor',
      password: PASSWORD,
    });
    expect(added.status).toBe(201);
    const { user } = (await added.json()) as { user: { id: string } };
    expect(user).toMatchObject({ username: 'ana', role: 'editor' });
    expect(user).not.toHaveProperty('passwordHash');
    const changed = await call(joe, 'PATCH', `/users/${user.id}`, {
      role: 'moderator',
    });
    expect(await changed.json()).toMatchObject({ user: { role: 'moderator' } });
    const list = (await (await call(joe, 'GET', '/users')).json()) as {
      users: { username: string; role: string }[];
    };
    expect(list.users.map((u) => [u.username, u.role])).toEqual([
      ['joe', 'owner'],
      ['ana', 'moderator'],
    ]);
  });

  it('checks a new user: the name, the role, the password and a taken name', async () => {
    const { call, joe } = await setup();
    const add = (body: object) =>
      call(joe, 'POST', '/users', {
        username: 'ana',
        role: 'editor',
        password: PASSWORD,
        ...body,
      });
    expect((await add({ username: 'a b' })).status).toBe(400);
    expect((await add({ role: 'admin' })).status).toBe(400);
    expect((await add({ password: 'short' })).status).toBe(400);
    expect((await add({})).status).toBe(201);
    expect((await add({})).status).toBe(409);
  });

  it('gives the posts of a removed user to the owner who removes the user, and an owner cannot remove itself', async () => {
    const { add, signIn, call, joe, posts } = await setup();
    const ana = await add('ana', 'editor');
    const cookie = await signIn('ana');
    const made = (await (
      await call(cookie, 'POST', '/posts', draft('anas'))
    ).json()) as {
      post: { id: string };
    };
    expect((await call(joe, 'DELETE', `/users/${ana.id}`)).status).toBe(200);
    expect((await posts.get(made.post.id))?.created_by).toBe('joe');
    await add('al', 'owner');
    expect((await call(joe, 'DELETE', '/users/joe')).status).toBe(409);
  });

  it('keeps one owner at least', async () => {
    const { call, joe } = await setup();
    expect(
      (await call(joe, 'PATCH', '/users/joe', { role: 'editor' })).status,
    ).toBe(409);
    expect((await call(joe, 'DELETE', '/users/joe')).status).toBe(409);
  });

  it('lets only the owner manage users', async () => {
    const { add, signIn, call } = await setup();
    await add('ana', 'editor');
    const ana = await signIn('ana');
    const res = await call(ana, 'GET', '/users');
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'forbidden' });
    expect(
      (
        await call(ana, 'POST', '/users', {
          username: 'x',
          role: 'owner',
          password: PASSWORD,
        })
      ).status,
    ).toBe(403);
  });
});

describe('the roles on the studio API', () => {
  it('a moderator moderates comments and sees no posts, cafes or users', async () => {
    const { add, signIn, call, store } = await setup();
    await add('bo', 'moderator');
    const bo = await signIn('bo');
    const comment = await store.addComment({
      postId: 'p',
      name: 'A',
      body: 'Hi',
    });
    expect((await call(bo, 'GET', '/comments')).status).toBe(200);
    expect(
      (
        await call(bo, 'PATCH', `/comments/${comment.id}`, {
          state: 'approved',
        })
      ).status,
    ).toBe(200);
    expect((await call(bo, 'GET', '/posts')).status).toBe(403);
    expect((await call(bo, 'GET', '/cafes')).status).toBe(403);
    expect((await call(bo, 'POST', '/posts', draft('x'))).status).toBe(403);
    expect((await call(bo, 'POST', '/instagram/sync')).status).toBe(403);
  });

  it('an editor makes posts and cafes, and does not moderate comments', async () => {
    const { add, signIn, call, store } = await setup();
    await add('ana', 'editor');
    const ana = await signIn('ana');
    const comment = await store.addComment({
      postId: 'p',
      name: 'A',
      body: 'Hi',
    });
    expect((await call(ana, 'GET', '/comments')).status).toBe(403);
    expect(
      (
        await call(ana, 'PATCH', `/comments/${comment.id}`, {
          state: 'approved',
        })
      ).status,
    ).toBe(403);
    expect((await call(ana, 'POST', '/cafes', { name: 'Kafé' })).status).toBe(
      201,
    );
    // The sync is not set up in the tests: past the check, it answers 503.
    expect((await call(ana, 'POST', '/instagram/sync')).status).toBe(503);
  });

  it('an editor changes own posts and drafts with no author, and no other post', async () => {
    const { add, signIn, call, joe } = await setup();
    await add('ana', 'editor');
    const ana = await signIn('ana');
    const made = (await (
      await call(ana, 'POST', '/posts', draft('anas'))
    ).json()) as {
      post: { id: string; created_by: string; can: Record<string, boolean> };
    };
    expect(made.post.created_by).toMatch(/^user-/);
    expect(made.post).toMatchObject({ source: 'studio' });
    expect(made.post.can).toEqual({
      update: true,
      publish: true,
      delete: true,
    });
    const joes = (await (
      await call(joe, 'POST', '/posts', draft('joes'))
    ).json()) as {
      post: { id: string };
    };
    const edit = (id: string) =>
      call(ana, 'PATCH', `/posts/${id}`, { title: 'New title' });
    expect((await edit(made.post.id)).status).toBe(200);
    expect((await edit('unassigned-draft')).status).toBe(200);
    expect((await edit(joes.post.id)).status).toBe(403);
    expect((await edit('unassigned-live')).status).toBe(403);
    // The photo, cafe and status routes of a post have the same rule.
    expect(
      (await call(ana, 'PUT', `/posts/${joes.post.id}/cafe`, { cafe_id: null }))
        .status,
    ).toBe(403);
    expect(
      (
        await call(ana, 'POST', `/posts/${joes.post.id}/status`, {
          to: 'published',
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(ana, 'PATCH', `/posts/${joes.post.id}/photos`, { order: [] }))
        .status,
    ).toBe(403);
    const shown = (await (
      await call(ana, 'GET', `/posts/${joes.post.id}`)
    ).json()) as {
      post: { can: Record<string, boolean> };
    };
    expect(shown.post.can).toEqual({
      update: false,
      publish: false,
      delete: false,
    });
    // No post, no check: 404 as before.
    expect((await edit('no-such-post')).status).toBe(404);
  });

  it('the bearer token of the review skill makes drafts with no author', async () => {
    const { app } = await setup();
    const res = await app.request('/studio/api/posts', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.STUDIO_API_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(draft('from-skill')),
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      post: { created_by: null, source: 'skill' },
    });
  });

  it('the bearer token has the service role: posts, cafes and the sync, but no users or comments', async () => {
    const { app, users } = await setup();
    const bo = await users.add({
      username: 'bo',
      name: null,
      role: 'moderator',
      passwordHash: 'h',
    });
    const token = (method: string, path: string, body?: unknown) =>
      app.request(`/studio/api${path}`, {
        method,
        headers: {
          authorization: `Bearer ${env.STUDIO_API_TOKEN}`,
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    expect((await token('GET', '/users')).status).toBe(403);
    expect(
      (
        await token('POST', '/users', {
          username: 'x1',
          role: 'owner',
          password: PASSWORD,
        })
      ).status,
    ).toBe(403);
    expect(
      (await token('PATCH', `/users/${bo.id}`, { role: 'owner' })).status,
    ).toBe(403);
    expect((await token('DELETE', `/users/${bo.id}`)).status).toBe(403);
    expect((await token('GET', '/comments')).status).toBe(403);
    expect((await token('GET', '/posts')).status).toBe(200);
    expect((await token('GET', '/cafes')).status).toBe(200);
  });
});

describe('the decisions in the studio page', () => {
  it('puts the principal and the decisions of the user in the page, safe for HTML', async () => {
    const { users, signIn, app } = await setup();
    await users.add({
      username: '</script><b>',
      name: null,
      role: 'moderator',
      passwordHash: await hashPassword(PASSWORD),
    });
    const cookie = await signIn('</script><b>');
    const html = await (
      await app.request('/studio', { headers: { cookie } })
    ).text();
    const json =
      /<script type="application\/json" id="benchdog-authz">(.*?)<\/script>/.exec(
        html,
      )?.[1];
    expect(json).toBeDefined();
    expect(json).not.toContain('<');
    const payload = JSON.parse(json!) as {
      principal: { roles: string[] };
      decisions: Record<string, boolean>;
    };
    expect(payload.principal.roles).toEqual(['moderator']);
    const user =
      /<script type="application\/json" id="studio-user">(.*?)<\/script>/.exec(
        html,
      )?.[1];
    expect(user).not.toContain('<');
    expect(JSON.parse(user!)).toMatchObject({
      username: '</script><b>',
      role: 'moderator',
    });
    expect(payload.decisions).toMatchObject({
      'update:comment': true,
      'read:post': false,
      'read:user': false,
    });
  });
});

describe('the credentials of a user', () => {
  const NEW = 'a new password of ana';
  const change = (
    call: (
      c: string,
      m: string,
      p: string,
      b?: unknown,
    ) => Response | Promise<Response>,
    cookie: string,
    body: unknown,
  ) => call(cookie, 'POST', '/me/password', body);

  it('a user changes the password with the current one: other sessions end, this one stays', async () => {
    const { add, signIn, call, app } = await setup();
    await add('ana', 'editor');
    const here = await signIn('ana');
    const there = await signIn('ana');
    expect(
      (await change(call, here, { current: 'wrong', password: NEW })).status,
    ).toBe(400);
    const res = await change(call, here, { current: PASSWORD, password: NEW });
    expect(res.status).toBe(200);
    const renewed = (res.headers.get('set-cookie') ?? '').split(';')[0]!;
    expect(renewed).toMatch(/^wct_studio=/);
    expect((await call(renewed, 'GET', '/whoami')).status).toBe(200);
    const old = await app.request('/studio/comments', {
      headers: { cookie: there },
    });
    expect(old.status).toBe(302);
    expect(await signIn('ana')).toBe('');
    expect(await signIn('ana', NEW)).toMatch(/^wct_studio=/);
  });

  it('refuses a short new password', async () => {
    const { add, signIn, call } = await setup();
    await add('ana', 'editor');
    const cookie = await signIn('ana');
    expect(
      (await change(call, cookie, { current: PASSWORD, password: 'short' }))
        .status,
    ).toBe(400);
  });

  it('when Joe has a password of his own, STUDIO_PASSWORD no longer signs him in', async () => {
    const { signIn, call, joe } = await setup();
    const res = await change(call, joe, {
      current: env.STUDIO_PASSWORD,
      password: NEW,
    });
    expect(res.status).toBe(200);
    expect(await signIn('joe', env.STUDIO_PASSWORD)).toBe('');
    expect(await signIn('joe', NEW)).toMatch(/^wct_studio=/);
  });

  it('signs out everywhere: each session of the user ends', async () => {
    const { add, signIn, call, app } = await setup();
    await add('ana', 'editor');
    const here = await signIn('ana');
    const there = await signIn('ana');
    expect((await call(here, 'POST', '/me/sign-out-everywhere')).status).toBe(
      200,
    );
    for (const cookie of [here, there])
      expect(
        (await app.request('/studio/comments', { headers: { cookie } })).status,
      ).toBe(302);
  });

  it('the bearer token has no password to change', async () => {
    const { app } = await setup();
    const res = await app.request('/studio/api/me/password', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.STUDIO_API_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ current: 'x', password: NEW }),
    });
    expect(res.status).toBe(403);
  });

  it('refuses a cookie of the old format (an expiry, with no user and no epoch)', async () => {
    const { app, joe } = await setup();
    const { createHmac } = await import('node:crypto');
    const value = String(Date.now() + 86_400_000);
    const signature = createHmac('sha256', env.STUDIO_SESSION_SECRET)
      .update(value)
      .digest('base64');
    const cookie = `wct_studio=${encodeURIComponent(`${value}.${signature}`)}`;
    expect(joe).toMatch(/^wct_studio=/);
    const res = await app.request('/studio/comments', { headers: { cookie } });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^\/studio\/login/);
  });
});

describe('a post route with no such post', () => {
  it('answers 404 before the handler runs, for each role', async () => {
    const { add, signIn, call, joe } = await setup();
    await add('bo', 'moderator');
    const bo = await signIn('bo');
    for (const cookie of [joe, bo]) {
      expect(
        (await call(cookie, 'POST', '/posts/no-such-post/photos/token', {}))
          .status,
      ).toBe(404);
      expect(
        (await call(cookie, 'POST', '/posts/no-such-post/polish')).status,
      ).toBe(404);
    }
  });
});
