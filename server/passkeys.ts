// Passkey sign-in for the studio (WebAuthn, through @simplewebauthn/server). 1Password, iCloud
// Keychain and the other passkey managers keep the key; the server keeps only the public key.
import type { Context, MiddlewareHandler } from 'hono';
import { Hono } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { html } from 'hono/html';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  WebAuthnCredential,
} from '@simplewebauthn/server';
import type { CommunityStore } from './community-store';
import { ipHash } from './ip-hash';
import type { PasskeyStore } from './passkey-store';
import { sameOrigin, siteOrigin } from './same-origin';
import { LOGIN_TRIES_PER_HOUR, safeNext } from './studio-auth';

/** The parts of @simplewebauthn/server that the studio uses. Tests give a stand-in. */
export interface WebAuthn {
  generateAuthenticationOptions(options: {
    rpID: string;
    userVerification: 'required';
  }): Promise<{ challenge: string }>;
  verifyAuthenticationResponse(options: {
    response: AuthenticationResponseJSON;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    credential: WebAuthnCredential;
    requireUserVerification: boolean;
  }): Promise<{
    verified: boolean;
    authenticationInfo?: { newCounter: number };
  }>;
  generateRegistrationOptions(options: {
    rpName: string;
    rpID: string;
    userName: string;
    attestationType: 'none';
    excludeCredentials: {
      id: string;
      transports?: string[];
    }[];
    authenticatorSelection: {
      residentKey: 'required';
      userVerification: 'required';
    };
  }): Promise<{ challenge: string }>;
  verifyRegistrationResponse(options: {
    response: RegistrationResponseJSON;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    requireUserVerification: boolean;
  }): Promise<{
    verified: boolean;
    registrationInfo?: { credential: WebAuthnCredential };
  }>;
}

export interface PasskeyOptions {
  keys: PasskeyStore;
  webauthn: WebAuthn;
  secret: string;
  /** For the rate limit of the sign-in tries, shared with the password form. */
  store: CommunityStore;
  salt: string;
  startSession: (c: Context, userId: string) => Promise<void>;
}

const CHALLENGE = 'wct_passkey';
const CHALLENGE_S = 300;
const COOKIE_OPTIONS = {
  path: '/studio',
  httpOnly: true,
  secure: true,
  sameSite: 'Lax',
} as const;

/** The site's host name: a passkey belongs to it. */
const rpID = (c: Context) => new URL(siteOrigin(c)).hostname;

const forbidden = (c: Context) =>
  c.text('Forbidden: the origin is not this site.', 403);

const noUser: MiddlewareHandler = async (c, next) => {
  if (!c.var.user) return c.text('Sign in as a user to manage passkeys.', 403);
  await next();
};

export function createPasskeys({
  keys,
  webauthn,
  secret,
  store,
  salt,
  startSession,
}: PasskeyOptions) {
  /** Keeps the challenge in a signed cookie for 5 minutes. */
  const keepChallenge = (c: Context, challenge: string) =>
    setSignedCookie(
      c,
      CHALLENGE,
      `${Date.now() + CHALLENGE_S * 1000}.${challenge}`,
      secret,
      { ...COOKIE_OPTIONS, maxAge: CHALLENGE_S },
    );
  /** Gives the kept challenge one time: the cookie goes in all cases. */
  const takeChallenge = async (c: Context) => {
    const value = await getSignedCookie(c, secret, CHALLENGE);
    deleteCookie(c, CHALLENGE, COOKIE_OPTIONS);
    if (typeof value !== 'string') return null;
    const dot = value.indexOf('.');
    return Number(value.slice(0, dot)) > Date.now()
      ? value.slice(dot + 1)
      : null;
  };

  /** The sign-in with a passkey: mount at /studio before the guard. */
  const signIn = new Hono();

  signIn.post('/login/passkey/options', async (c) => {
    if (!sameOrigin(c)) return forbidden(c);
    const options = await webauthn.generateAuthenticationOptions({
      rpID: rpID(c),
      userVerification: 'required',
    });
    await keepChallenge(c, options.challenge);
    return c.json(options);
  });

  signIn.post('/login/passkey', async (c) => {
    if (!sameOrigin(c)) return forbidden(c);
    const retry = await store.rateHit(
      ipHash(c, salt),
      'login',
      LOGIN_TRIES_PER_HOUR,
    );
    if (retry != null) {
      c.header('Retry-After', String(retry));
      return c.json({ error: 'Too many tries. Try again later.' }, 429);
    }
    const challenge = await takeChallenge(c);
    type Body = { response?: AuthenticationResponseJSON; next?: unknown };
    const body = await c.req.json<Body>().catch((): Body => ({}));
    const key = body.response ? await keys.get(body.response.id) : null;
    const refuse = () => c.json({ error: 'The passkey sign-in failed.' }, 400);
    if (!challenge || !body.response || !key) return refuse();
    const result = await webauthn
      .verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: challenge,
        expectedOrigin: siteOrigin(c),
        expectedRPID: rpID(c),
        credential: {
          id: key.id,
          publicKey: key.publicKey,
          counter: key.counter,
          transports: key.transports,
        },
        requireUserVerification: true,
      })
      .catch(() => null);
    if (!result?.verified || !result.authenticationInfo) return refuse();
    await keys.used(key.id, result.authenticationInfo.newCounter);
    await startSession(c, key.userId);
    return c.json({ next: safeNext(body.next, siteOrigin(c)) });
  });

  /**
   * The passkey list of the signed-in user, and adding or removing a key: mount at /studio after
   * the guard. The bearer token has no user, so it has no passkeys.
   */
  const manage = new Hono();
  manage.use('/passkeys', noUser);
  manage.use('/passkeys/*', noUser);

  manage.get('/passkeys', async (c) =>
    c.html(listPage(await keys.all(c.var.user!.id))),
  );

  manage.post('/passkeys/options', async (c) => {
    const user = c.var.user!;
    const options = await webauthn.generateRegistrationOptions({
      rpName: 'World Coffee Tour Studio',
      rpID: rpID(c),
      userName: user.username,
      attestationType: 'none',
      excludeCredentials: (await keys.all(user.id)).map((k) => ({
        id: k.id,
        transports: k.transports,
      })),
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'required',
      },
    });
    await keepChallenge(c, options.challenge);
    return c.json(options);
  });

  manage.post('/passkeys', async (c) => {
    const challenge = await takeChallenge(c);
    const response = await c.req
      .json<RegistrationResponseJSON>()
      .catch(() => null);
    const refuse = () => c.json({ error: 'The passkey was not added.' }, 400);
    if (!challenge || !response) return refuse();
    const result = await webauthn
      .verifyRegistrationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: siteOrigin(c),
        expectedRPID: rpID(c),
        requireUserVerification: true,
      })
      .catch(() => null);
    if (!result?.verified || !result.registrationInfo) return refuse();
    const {
      id,
      publicKey,
      counter,
      transports: list = [],
    } = result.registrationInfo.credential;
    await keys.add({
      id,
      userId: c.var.user!.id,
      publicKey,
      counter,
      transports: list,
    });
    return c.json({ ok: true });
  });

  manage.post('/passkeys/:id/remove', async (c) => {
    await keys.remove(c.req.param('id'), c.var.user!.id);
    return c.redirect('/studio/passkeys', 303);
  });

  return { signIn, manage };
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : 'never');

const listPage = (list: Awaited<ReturnType<PasskeyStore['all']>>) =>
  html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Passkeys · Studio</title>
        <link rel="stylesheet" href="/app.css" />
      </head>
      <body>
        <main class="sign-in">
          <h1 class="display">Passkeys</h1>
          <p class="muted">
            A passkey signs you in with Face ID, Touch ID or 1Password, with no
            password.
          </p>
          ${
            list.length
              ? html`<ul>
                  ${list.map(
                    (k) =>
                      html`<li>
                        Added ${day(k.createdAt)}, last used
                        ${day(k.lastUsedAt)}
                        <form
                          method="post"
                          action="/studio/passkeys/${encodeURIComponent(k.id)}/remove"
                        >
                          <button type="submit" class="btn small">
                            Remove
                          </button>
                        </form>
                      </li>`,
                  )}
                </ul>`
              : html`<p>No passkey yet.</p>`
          }
          <button type="button" class="btn primary" data-passkey-add>
            Add a passkey
          </button>
          <p class="error" data-passkey-error hidden role="alert"></p>
          <a href="/studio">Back to the studio</a>
        </main>
        <script type="module" src="/islands/passkey.js"></script>
      </body>
    </html>`;
