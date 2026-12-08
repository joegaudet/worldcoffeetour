// The studio sign-in: a password form that a password manager can fill, a signed session cookie,
// and the bearer token of the review skill. It is its own module, so it can move into a Workbench
// auth package later.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { html } from 'hono/html';
import type { CommunityStore } from './community-store';
import { ipHash } from './ip-hash';
import { sameOrigin } from './same-origin';

export interface StudioAuthOptions {
  password: string;
  /** The bearer token of the review skill and other scripts. */
  token: string;
  /** The key that signs the session cookie. A new key signs everyone out. */
  secret: string;
  /** Keeps the rate limit of the sign-in tries. */
  store: CommunityStore;
  /** The salt of the IP hash of the rate limit. */
  salt: string;
}

const USER = 'joe';
const COOKIE = 'wct_studio';
const SESSION_DAYS = 30;
const SESSION_S = SESSION_DAYS * 86_400;
/** Each try counts, so a mistyped password does not lock Joe out at once. */
export const LOGIN_TRIES_PER_HOUR = 10;
const HOME = '/studio';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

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
}: StudioAuthOptions) {
  const hasSession = async (c: Context) => {
    const value = await getSignedCookie(c, secret, COOKIE);
    // The expiry is in the signed value: the browser's Max-Age alone does not end a session.
    return typeof value === 'string' && Number(value) > Date.now();
  };
  /** Sets the session cookie: a password or a passkey sign-in passed. */
  const startSession = (c: Context) =>
    setSignedCookie(c, COOKIE, String(Date.now() + SESSION_S * 1000), secret, {
      path: HOME,
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      maxAge: SESSION_S,
    });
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
    const ok =
      same(field('username'), USER) && same(field('password'), password);
    if (!ok) return c.html(page(next, true), 401);
    await startSession(c);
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
    if (hasToken(c)) return next();
    if (await hasSession(c)) {
      if (!SAFE_METHODS.has(c.req.method) && !sameOrigin(c))
        return c.text('Forbidden: the origin is not this site.', 403);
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

  return { routes, guard, startSession };
}
