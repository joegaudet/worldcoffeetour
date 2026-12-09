// The studio sign-in: a password form that a password manager can fill, a signed session cookie
// for each user, and the bearer token of the review skill. It is its own module, so it can move
// into a Workbench auth package later.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { html, raw } from 'hono/html';
import { ICON_LINKS, STUDIO_APP_TAGS } from './head-tags';
import type { Principal } from '@benchdog-ts/authz';
import type { CommunityStore } from './community-store';
import { ipHash } from './ip-hash';
import { sameOrigin } from './same-origin';
import {
  checkPassword,
  DUMMY_HASH,
  FIRST_OWNER,
  hashPassword,
  MIN_PASSWORD,
  type StudioUser,
  type UsersStore,
} from './users-store';

declare module 'hono' {
  interface ContextVariableMap {
    /** Who asks: a studio user, or the service of the bearer token. Set by the guard. */
    principal: Principal;
    /** The signed-in user. Null for the bearer token. */
    user: StudioUser | null;
  }
}

export interface StudioAuthOptions {
  /** The password of the first owner (Joe) while he has no password hash. */
  password: string;
  /** The bearer token of the review skill and other scripts. */
  token: string;
  /** The key that signs the session cookie. A new key signs everyone out. */
  secret: string;
  /** Keeps the rate limit of the sign-in tries. */
  store: CommunityStore;
  /** The salt of the IP hash of the rate limit. */
  salt: string;
  users: UsersStore;
}

const COOKIE = 'wct_studio';
const SESSION_DAYS = 30;
const SESSION_S = SESSION_DAYS * 86_400;
/** Each try counts, so a mistyped password does not lock Joe out at once. */
export const LOGIN_TRIES_PER_HOUR = 10;
const HOME = '/studio';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The principal of a user: the role of the user is its claim role (server/studio-policy.ts). */
export const principalOf = (user: StudioUser): Principal => ({
  id: user.id,
  kind: 'user',
  roles: [user.role],
  attributes: { username: user.username },
});

/** The bearer token: the review skill and other scripts. Its role is `service` (no users, no comments). */
const TOKEN_PRINCIPAL: Principal = {
  id: 'studio-token',
  kind: 'service',
  roles: ['service'],
  attributes: {},
};

/**
 * The password check of the sign-in. It runs scrypt each time, on a dummy hash when the user
 * does not exist or has no hash, so the time of the answer does not tell which user names
 * exist. Joe with no hash signs in with STUDIO_PASSWORD.
 */
export async function passwordOk(
  user: { username: string; passwordHash: string | null } | null,
  password: string,
  envPassword: string,
  check = checkPassword,
): Promise<boolean> {
  const ok = await check(password, user?.passwordHash ?? DUMMY_HASH);
  if (user?.passwordHash) return ok;
  return user?.username === FIRST_OWNER && same(password, envPassword);
}

/** Compares two strings in a time that does not depend on where they differ. */
export function same(a: string, b: string): boolean {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** The studio page to open after the sign-in. Anything else (another site, the sign-in page) gives the studio home. */
export function safeNext(next: unknown, origin: string): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return HOME;
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return HOME;
  }
  const inStudio = url.pathname === HOME || url.pathname.startsWith(`${HOME}/`);
  if (
    url.origin !== origin ||
    !inStudio ||
    url.pathname.startsWith(`${HOME}/login`)
  )
    return HOME;
  return url.pathname + url.search;
}

const page = (next: string, error: boolean) =>
  html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Sign in · Studio</title>
        <link rel="stylesheet" href="/app.css" />
        ${raw(`${ICON_LINKS}${STUDIO_APP_TAGS}`)}
      </head>
      <body>
        <main>
          <form method="post" action="/studio/login" class="sign-in">
            <h1 class="display">Sign in to the studio</h1>
            <button
              type="button"
              class="btn primary"
              data-passkey-sign-in
              hidden
            >
              Sign in with a passkey
            </button>
            <p class="error" data-passkey-error hidden role="alert"></p>
            ${
              error
                ? html`<p role="alert" class="error">
                    That user name or password is not correct.
                  </p>`
                : ''
            }
            <input type="hidden" name="next" value="${next}" />
            <label
              >User name
              <input
                class="sign-in-input"
                name="username"
                autocomplete="username webauthn"
                autocapitalize="none"
                required
            /></label>
            <label
              >Password
              <input
                class="sign-in-input"
                type="password"
                name="password"
                autocomplete="current-password"
                required
            /></label>
            <button type="submit" class="btn">Sign in</button>
            <p class="muted">
              You stay signed in for ${SESSION_DAYS} days on this device.
            </p>
          </form>
        </main>
        <script type="module" src="/islands/passkey.js"></script>
      </body>
    </html>`;

export function createStudioAuth({
  password,
  token,
  secret,
  store,
  salt,
  users,
}: StudioAuthOptions) {
  /**
   * The user of a valid session, or null. The cookie is `<user id>|<epoch>|<expiry>`. A removed
   * user, an old epoch or a cookie of another format has no session.
   */
  const sessionUser = async (c: Context) => {
    const value = await getSignedCookie(c, secret, COOKIE);
    if (typeof value !== 'string') return null;
    const parts = value.split('|');
    if (parts.length !== 3) return null;
    const [userId = '', epoch, expiry] = parts;
    // The expiry is in the signed value: the browser's Max-Age alone does not end a session.
    if (!(Number(expiry) > Date.now())) return null;
    const found = await users.session(userId);
    return found && String(found.epoch) === epoch ? found.user : null;
  };
  /** Sets the session cookie of the user: a password or a passkey sign-in passed. */
  const startSession = async (c: Context, userId: string) => {
    const found = await users.session(userId);
    if (!found) throw new Error('No such user for the session.');
    await setSignedCookie(
      c,
      COOKIE,
      `${userId}|${found.epoch}|${Date.now() + SESSION_S * 1000}`,
      secret,
      {
        path: HOME,
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
        maxAge: SESSION_S,
      },
    );
  };
  const hasToken = (c: Context) => {
    const header = c.req.header('authorization') ?? '';
    return header.startsWith('Bearer ') && same(header.slice(7), token);
  };

  /** The sign-in page and the sign-out: mount at /studio before the guard. */
  const routes = new Hono();

  routes.get('/login', (c) =>
    c.html(
      page(safeNext(c.req.query('next'), new URL(c.req.url).origin), false),
    ),
  );

  routes.post('/login', async (c) => {
    if (!sameOrigin(c))
      return c.text('Forbidden: the origin is not this site.', 403);
    const retry = await store.rateHit(
      ipHash(c, salt),
      'login',
      LOGIN_TRIES_PER_HOUR,
    );
    if (retry != null) {
      c.header('Retry-After', String(retry));
      return c.text('Too many tries. Try again later.', 429);
    }
    const form = await c.req.parseBody();
    const next = safeNext(form['next'], new URL(c.req.url).origin);
    const field = (name: string) => {
      const value = form[name];
      return typeof value === 'string' ? value : '';
    };
    const user = await users.byUsername(field('username').trim().toLowerCase());
    const ok = await passwordOk(user, field('password'), password);
    if (!user || !ok) return c.html(page(next, true), 401);
    await startSession(c, user.id);
    return c.redirect(next, 303);
  });

  routes.post('/logout', (c) => {
    if (!sameOrigin(c))
      return c.text('Forbidden: the origin is not this site.', 403);
    deleteCookie(c, COOKIE, { path: HOME, secure: true });
    return c.redirect(`${HOME}/login`, 303);
  });

  /**
   * Lets in the bearer token, or a valid session whose changes come from this site. With neither,
   * a page asks for the sign-in and a change gets 401.
   */
  const guard: MiddlewareHandler = async (c, next) => {
    // A script with the token sends no cookie, so only a session needs the CSRF check.
    if (hasToken(c)) {
      c.set('principal', TOKEN_PRINCIPAL);
      c.set('user', null);
      return next();
    }
    const user = await sessionUser(c);
    if (user) {
      if (!SAFE_METHODS.has(c.req.method) && !sameOrigin(c))
        return c.text('Forbidden: the origin is not this site.', 403);
      c.set('principal', principalOf(user));
      c.set('user', user);
      return next();
    }
    if (c.req.method === 'GET' || c.req.method === 'HEAD') {
      const url = new URL(c.req.url);
      return c.redirect(
        `${HOME}/login?next=${encodeURIComponent(url.pathname + url.search)}`,
        302,
      );
    }
    return c.text('Sign in first.', 401);
  };

  /**
   * The credentials of the signed-in user: mount at /studio/api after the guard. The bearer
   * token has no user, so it gets 403.
   */
  const me = new Hono();
  me.use('/me/*', async (c, next) => {
    if (!c.var.user) return c.json({ error: 'Sign in as a user.' }, 403);
    await next();
  });

  // A new password needs the current one. The other sessions end, and this one starts again.
  me.post('/me/password', async (c) => {
    const user = c.var.user!;
    const body: unknown = await c.req.json().catch(() => null);
    const field = (name: string) => {
      const value =
        body && typeof body === 'object'
          ? (body as Record<string, unknown>)[name]
          : undefined;
      return typeof value === 'string' ? value : '';
    };
    const next = field('password');
    if (next.length < MIN_PASSWORD)
      return c.json(
        { error: `The new password needs ${MIN_PASSWORD} characters or more.` },
        400,
      );
    const stored = await users.byUsername(user.username);
    if (!(await passwordOk(stored, field('current'), password)))
      return c.json({ error: 'The current password is not correct.' }, 400);
    await users.setPassword(user.id, await hashPassword(next));
    await startSession(c, user.id);
    return c.json({ ok: true });
  });

  me.post('/me/sign-out-everywhere', async (c) => {
    await users.endSessions(c.var.user!.id);
    deleteCookie(c, COOKIE, { path: HOME, secure: true });
    return c.json({ ok: true });
  });

  return { routes, guard, startSession, me };
}
