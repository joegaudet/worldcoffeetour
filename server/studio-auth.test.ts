import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from './app';
import type { Render } from '@veneer-ts/ssr';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { passwordOk } from './studio-auth';
import { DUMMY_HASH } from './users-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const ORIGIN = 'http://localhost';
const DAY_MS = 86_400_000;

function setup() {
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
  const app = createServer({ render, env, repo, store: memoryStore() });

  /** Posts the sign-in form, as a browser on this site does. */
  const signIn = (
    password = env.STUDIO_PASSWORD,
    {
      next,
      origin = ORIGIN,
      ip = '1.2.3.4',
    }: { next?: string; origin?: string; ip?: string } = {},
  ) => {
    const body = new URLSearchParams({ username: 'joe', password });
    if (next !== undefined) body.set('next', next);
    return app.request('/studio/login', {
      method: 'POST',
      body,
      headers: {
        origin,
        'content-type': 'application/x-www-form-urlencoded',
        'x-forwarded-for': ip,
      },
    });
  };
  /** The session cookie of a sign-in response, as the browser sends it back. */
  const cookieOf = (res: Response) =>
    (res.headers.get('set-cookie') ?? '').split(';')[0]!;

  return { app, render, signIn, cookieOf };
}

afterEach(() => vi.useRealTimers());

describe('studio sign-in', () => {
  it('sends a browser with no session to the sign-in page, and keeps where it was going', async () => {
    const { app, render } = setup();
    const res = await app.request('/studio/comments');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(
      '/studio/login?next=%2Fstudio%2Fcomments',
    );
    expect(render).not.toHaveBeenCalled();
  });

  it('refuses a change with no session (no redirect for a POST)', async () => {
    const res = await setup().app.request('/studio/api/comments/x', {
      method: 'PATCH',
      headers: { origin: ORIGIN },
    });
    expect(res.status).toBe(401);
  });

  it('shows a sign-in form that a password manager can fill, and nothing caches it', async () => {
    const res = await setup().app.request(
      '/studio/login?next=%2Fstudio%2Fcomments',
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const html = (await res.text()).replace(/\s+/g, ' ');
    const tag = (name: string, attrs: string[]) =>
      [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].some(([t]) =>
        attrs.every((a) => t.includes(a)),
      );
    expect(tag('form', ['method="post"', 'action="/studio/login"'])).toBe(true);
    expect(
      tag('input', ['name="username"', 'autocomplete="username webauthn"']),
    ).toBe(true);
    expect(
      tag('input', [
        'type="password"',
        'name="password"',
        'autocomplete="current-password"',
      ]),
    ).toBe(true);
    expect(tag('button', ['type="submit"'])).toBe(true);
    expect(tag('input', ['name="next"', 'value="/studio/comments"'])).toBe(
      true,
    );
  });

  it('refuses a wrong password and shows the form again with an error', async () => {
    const res = await setup().signIn('wrong');
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(await res.text()).toContain('role="alert"');
  });

  it('refuses a wrong user name', async () => {
    const { app } = setup();
    const res = await app.request('/studio/login', {
      method: 'POST',
      body: new URLSearchParams({
        username: 'eve',
        password: env.STUDIO_PASSWORD,
      }),
      headers: {
        origin: ORIGIN,
        'content-type': 'application/x-www-form-urlencoded',
      },
    });
    expect(res.status).toBe(401);
  });

  it('signs in with the password: a safe session cookie, then on to next', async () => {
    const res = await setup().signIn(env.STUDIO_PASSWORD, {
      next: '/studio/comments',
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/studio/comments');
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^wct_studio=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/studio/);
    expect(cookie).toMatch(/Max-Age=2592000/);
  });

  it('opens the studio with the session cookie', async () => {
    const { app, signIn, cookieOf } = setup();
    const cookie = cookieOf(await signIn());
    const res = await app.request('/studio/comments', { headers: { cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('refuses a changed cookie', async () => {
    const { app, signIn, cookieOf } = setup();
    const cookie = cookieOf(await signIn()).replace(/=(.)/, '=9');
    const res = await app.request('/studio/comments', { headers: { cookie } });
    expect(res.status).toBe(302);
  });

  it('refuses a session after 30 days, also when the browser still sends the cookie', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T12:00:00Z') });
    const { app, signIn, cookieOf } = setup();
    const cookie = cookieOf(await signIn());
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    const res = await app.request('/studio/comments', { headers: { cookie } });
    expect(res.status).toBe(302);
  });

  it('refuses a sign-in that comes from another site', async () => {
    const res = await setup().signIn(env.STUDIO_PASSWORD, {
      origin: 'https://evil.example',
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it.each([
    ['//evil.com/studio/x'],
    ['/\\evil.com'],
    ['https://evil.com/studio/'],
    ['/studio/login'],
    ['/about'],
    ['javascript:alert(1)'],
  ])('goes to /studio, not to the unsafe next %s', async (next) => {
    const res = await setup().signIn(env.STUDIO_PASSWORD, { next });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/studio');
  });

  it('limits the tries of one address: the 11th try in an hour gets 429', async () => {
    const { signIn } = setup();
    for (let i = 0; i < 10; i++)
      expect((await signIn('wrong')).status).toBe(401);
    const res = await signIn(env.STUDIO_PASSWORD);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toMatch(/^\d+$/);
  });

  it('signs out: the cookie goes, and the studio asks for the password again', async () => {
    const { app, signIn, cookieOf } = setup();
    const cookie = cookieOf(await signIn());
    const res = await app.request('/studio/logout', {
      method: 'POST',
      headers: { cookie, origin: ORIGIN },
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/studio/login');
    expect(res.headers.get('set-cookie')).toMatch(/^wct_studio=;.*Max-Age=0/);
  });

  it('refuses a cookie-authenticated change from another site', async () => {
    const { app, signIn, cookieOf } = setup();
    const cookie = cookieOf(await signIn());
    const res = await app.request('/studio/api/comments/x', {
      method: 'PATCH',
      headers: { cookie, origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
  });

  it('refuses a cookie-authenticated change with no Origin header', async () => {
    const { app, signIn, cookieOf } = setup();
    const cookie = cookieOf(await signIn());
    const res = await app.request('/studio/api/comments/x', {
      method: 'PATCH',
      headers: { cookie },
    });
    expect(res.status).toBe(403);
  });

  it('keeps the bearer token of the review skill working', async () => {
    const res = await setup().app.request('/studio/api/whoami', {
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(res.status).toBe(200);
  });

  it('lets a script with the bearer token change data with no Origin header (no cookie, so no CSRF)', async () => {
    const res = await setup().app.request('/studio/api/posts/x', {
      method: 'PATCH',
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(401);
  });

  it('no longer accepts HTTP Basic auth', async () => {
    const res = await setup().app.request('/studio/comments', {
      headers: { authorization: `Basic ${btoa(`joe:${env.STUDIO_PASSWORD}`)}` },
    });
    expect(res.status).toBe(302);
  });

  it('needs the session secret to start', () => {
    const rest = { ...env, STUDIO_SESSION_SECRET: undefined };
    const repo = { loadTour: () => Promise.resolve([]) } as unknown as Repo;
    expect(() =>
      createServer({
        render: vi.fn<Render>(),
        env: rest,
        repo,
        store: memoryStore(),
      }),
    ).toThrow(/STUDIO_SESSION_SECRET/);
  });
});

describe('the password check of the sign-in', () => {
  const check = vi.fn<(password: string, hash: string) => Promise<boolean>>(
    () => Promise.resolve(true),
  );
  afterEach(() => check.mockClear());

  it('runs scrypt on a dummy hash for a user that does not exist, so the answer takes the same time', async () => {
    expect(await passwordOk(null, 'pw', 'env-pw', check)).toBe(false);
    expect(check).toHaveBeenCalledWith('pw', DUMMY_HASH);
  });

  it('runs scrypt on a dummy hash for Joe with no hash, and then checks STUDIO_PASSWORD', async () => {
    const joe = { username: 'joe', passwordHash: null };
    expect(await passwordOk(joe, 'env-pw', 'env-pw', check)).toBe(true);
    expect(check).toHaveBeenCalledWith('env-pw', DUMMY_HASH);
    expect(
      await passwordOk(
        { username: 'bo', passwordHash: null },
        'env-pw',
        'env-pw',
        check,
      ),
    ).toBe(false);
  });

  it('checks the hash of a user that has one', async () => {
    const ana = { username: 'ana', passwordHash: 'scrypt$h' };
    expect(await passwordOk(ana, 'pw', 'env-pw', check)).toBe(true);
    expect(check).toHaveBeenCalledWith('pw', 'scrypt$h');
  });
});
