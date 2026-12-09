import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Render } from '@veneer-ts/ssr';
import { createServer } from './app';
import type { Repo } from './data';
import { memoryStore } from './community-store';
import { memoryPasskeys, type Passkey } from './passkey-store';
import type { WebAuthn } from './passkeys';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};
const ORIGIN = 'http://localhost';
const KEY: Passkey = {
  id: 'cred-1',
  userId: 'joe',
  publicKey: new Uint8Array([1, 2, 3]),
  counter: 0,
  transports: ['internal'],
  createdAt: '2026-12-08T00:00:00.000Z',
  lastUsedAt: null,
};

/** A WebAuthn stand-in: the library's own checks have their own tests. */
function fakeWebAuthn() {
  return {
    generateAuthenticationOptions: vi.fn<
      WebAuthn['generateAuthenticationOptions']
    >(() => Promise.resolve({ challenge: 'auth-challenge' })),
    verifyAuthenticationResponse: vi.fn<
      WebAuthn['verifyAuthenticationResponse']
    >(() =>
      Promise.resolve({
        verified: true,
        authenticationInfo: { newCounter: 0 },
      }),
    ),
    generateRegistrationOptions: vi.fn<WebAuthn['generateRegistrationOptions']>(
      () => Promise.resolve({ challenge: 'reg-challenge' }),
    ),
    verifyRegistrationResponse: vi.fn<WebAuthn['verifyRegistrationResponse']>(
      () =>
        Promise.resolve({
          verified: true,
          registrationInfo: {
            credential: {
              id: 'cred-2',
              publicKey: new Uint8Array([4, 5]),
              counter: 0,
              transports: ['hybrid'],
            },
          },
        }),
    ),
  } satisfies WebAuthn;
}

function setup(keys: Passkey[] = [KEY]) {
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
  const passkeys = memoryPasskeys(keys);
  const webauthn = fakeWebAuthn();
  const app = createServer({
    render,
    env,
    repo,
    store: memoryStore(),
    passkeys,
    webauthn,
  });
  const cookies = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0]!)
      .filter((c) => !c.endsWith('='));
  const post = (path: string, body: unknown, cookie = '', origin = ORIGIN) =>
    app.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { origin, cookie, 'content-type': 'application/json' },
    });
  /** A session, from the password form. */
  const session = async () => {
    const res = await app.request('/studio/login', {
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
    return cookies(res).join('; ');
  };
  return { app, passkeys, webauthn, cookies, post, session };
}

afterEach(() => vi.useRealTimers());

describe('passkey sign-in', () => {
  it('the sign-in page offers a passkey, in the user name field too (autofill)', async () => {
    const html = (
      await (await setup().app.request('/studio/login')).text()
    ).replace(/\s+/g, ' ');
    expect(html).toContain('autocomplete="username webauthn"');
    expect(html).toContain('data-passkey-sign-in');
    expect(html).toContain('<script type="module" src="/islands/passkey.js">');
  });

  it('gives options with a challenge, and keeps the challenge in a short signed cookie', async () => {
    const { post, webauthn } = setup();
    const res = await post('/studio/login/passkey/options', {});
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ challenge: 'auth-challenge' });
    expect(webauthn.generateAuthenticationOptions).toHaveBeenCalledWith(
      expect.objectContaining({ rpID: 'localhost' }),
    );
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^wct_passkey=/);
    expect(cookie).toMatch(/Max-Age=300/);
    expect(cookie).toMatch(/HttpOnly/);
  });

  it('signs in with a known passkey: a session, the new counter, and the challenge is used up', async () => {
    const { post, cookies, webauthn, passkeys } = setup();
    const challenge = cookies(
      await post('/studio/login/passkey/options', {}),
    ).join('; ');
    const res = await post(
      '/studio/login/passkey',
      { response: { id: 'cred-1' }, next: '/studio/comments' },
      challenge,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: '/studio/comments' });
    expect(
      webauthn.verifyAuthenticationResponse.mock.calls[0]?.[0],
    ).toMatchObject({
      expectedChallenge: 'auth-challenge',
      expectedOrigin: ORIGIN,
      expectedRPID: 'localhost',
      credential: { id: 'cred-1', counter: 0 },
    });
    const set = res.headers.getSetCookie().join('\n');
    expect(set).toMatch(/wct_studio=[^;]+/);
    expect(set).toMatch(/wct_passkey=;.*Max-Age=0/);
    expect((await passkeys.get('cred-1'))?.lastUsedAt).not.toBeNull();
  });

  it('refuses a sign-in with no challenge (a used or a missing one)', async () => {
    const res = await setup().post('/studio/login/passkey', {
      response: { id: 'cred-1' },
    });
    expect(res.status).toBe(400);
    expect(res.headers.get('set-cookie') ?? '').not.toMatch(/wct_studio=[^;]/);
  });

  it('refuses a challenge older than 5 minutes', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T12:00:00Z') });
    const { post, cookies } = setup();
    const challenge = cookies(
      await post('/studio/login/passkey/options', {}),
    ).join('; ');
    vi.setSystemTime(Date.now() + 6 * 60_000);
    const res = await post(
      '/studio/login/passkey',
      { response: { id: 'cred-1' } },
      challenge,
    );
    expect(res.status).toBe(400);
  });

  it('refuses a passkey that the studio does not know', async () => {
    const { post, cookies } = setup();
    const challenge = cookies(
      await post('/studio/login/passkey/options', {}),
    ).join('; ');
    const res = await post(
      '/studio/login/passkey',
      { response: { id: 'nope' } },
      challenge,
    );
    expect(res.status).toBe(400);
  });

  it('refuses a response that does not verify, or that the library rejects', async () => {
    const { post, cookies, webauthn } = setup();
    webauthn.verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: false,
    });
    let challenge = cookies(
      await post('/studio/login/passkey/options', {}),
    ).join('; ');
    expect(
      (
        await post(
          '/studio/login/passkey',
          { response: { id: 'cred-1' } },
          challenge,
        )
      ).status,
    ).toBe(400);
    webauthn.verifyAuthenticationResponse.mockRejectedValueOnce(
      new Error('bad signature'),
    );
    challenge = cookies(await post('/studio/login/passkey/options', {})).join(
      '; ',
    );
    expect(
      (
        await post(
          '/studio/login/passkey',
          { response: { id: 'cred-1' } },
          challenge,
        )
      ).status,
    ).toBe(400);
  });

  it('refuses a passkey sign-in from another site', async () => {
    const { post, cookies } = setup();
    const challenge = cookies(
      await post('/studio/login/passkey/options', {}),
    ).join('; ');
    const res = await post(
      '/studio/login/passkey',
      { response: { id: 'cred-1' } },
      challenge,
      'https://evil.example',
    );
    expect(res.status).toBe(403);
  });
});

describe('passkey management', () => {
  it('needs a session to add a passkey', async () => {
    const res = await setup().post('/studio/passkeys/options', {});
    expect(res.status).toBe(401);
  });

  it('adds a passkey: the options leave out the known keys, then the new key is saved', async () => {
    const { post, cookies, session, webauthn, passkeys } = setup();
    const signedIn = await session();
    const options = await post('/studio/passkeys/options', {}, signedIn);
    expect(options.status).toBe(200);
    expect(webauthn.generateRegistrationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        rpID: 'localhost',
        userName: 'joe',
        attestationType: 'none',
        excludeCredentials: [{ id: 'cred-1', transports: ['internal'] }],
      }),
    );
    const challenge = [signedIn, ...cookies(options)].join('; ');
    const res = await post('/studio/passkeys', { id: 'cred-2' }, challenge);
    expect(res.status).toBe(200);
    expect(webauthn.verifyRegistrationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedChallenge: 'reg-challenge',
        expectedOrigin: ORIGIN,
      }),
    );
    expect((await passkeys.all('joe')).map((k) => k.id)).toEqual([
      'cred-1',
      'cred-2',
    ]);
  });

  it('lists the passkeys, and removes one', async () => {
    const { app, session, passkeys } = setup();
    const cookie = await session();
    const page = await app.request('/studio/passkeys', { headers: { cookie } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('data-passkey-add');
    const res = await app.request('/studio/passkeys/cred-1/remove', {
      method: 'POST',
      headers: { cookie, origin: ORIGIN },
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/studio/passkeys');
    expect(await passkeys.all('joe')).toEqual([]);
  });

  it('shows and removes only the keys of the signed-in user', async () => {
    const other = { ...KEY, id: 'cred-ana', userId: 'ana' };
    const { app, session, passkeys } = setup([KEY, other]);
    const cookie = await session();
    const page = await (
      await app.request('/studio/passkeys', { headers: { cookie } })
    ).text();
    expect(page).toContain('/studio/passkeys/cred-1/remove');
    expect(page).not.toContain('cred-ana');
    await app.request('/studio/passkeys/cred-ana/remove', {
      method: 'POST',
      headers: { cookie, origin: ORIGIN },
    });
    expect(await passkeys.get('cred-ana')).not.toBeNull();
  });

  it('signs in as the user of the passkey', async () => {
    const { app, post, cookies } = setup();
    const challenge = cookies(
      await post('/studio/login/passkey/options', {}),
    ).join('; ');
    const signedIn = await post(
      '/studio/login/passkey',
      { response: { id: 'cred-1' } },
      challenge,
    );
    const cookie = cookies(signedIn).join('; ');
    const who = await app.request('/studio/api/whoami', {
      headers: { cookie },
    });
    expect(await who.json()).toMatchObject({ user: { username: 'joe' } });
  });
});
