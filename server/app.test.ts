import { describe, expect, it, vi } from 'vitest';
import { createServer } from './app';
import type { Repo } from './data';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
};
const basic = (user: string, pass: string) =>
  `Basic ${btoa(`${user}:${pass}`)}`;

function setup() {
  const render = vi.fn(
    (request: { url: string; props: Record<string, unknown> }) =>
      Promise.resolve({
        status: 200,
        head: '<title>T</title>',
        body: `<main>page ${request.url}</main>`,
        headers: {},
        state: { url: request.url, props: request.props },
      }),
  );
  const getStop = vi.fn((slug: string) =>
    Promise.resolve(slug === 'le-k' ? { slug: 'le-k', title: 'Le K' } : null),
  );
  const repo = {
    getStop,
    listStops: vi.fn(() =>
      Promise.resolve([
        {
          slug: 'le-k',
          title: 'Le K',
          rating: '4',
          visitedOn: '2026-07-27',
          city: 'Montréal',
          country: 'Canada',
          continent: 'North America',
          photo: null,
          lat: 45.52,
          lng: -73.58,
        },
      ]),
    ),
  } as unknown as Repo;
  return { render, repo, getStop, app: createServer({ render, env, repo }) };
}

describe('server', () => {
  it('answers /health with no auth', async () => {
    const res = await setup().app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('renders a reader page through Veneer', async () => {
    const { app, render } = setup();
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<main>page /</main>');
    expect(render).toHaveBeenCalledOnce();
  });

  it('asks for the password on /studio with no credentials', async () => {
    const { app, render } = setup();
    const res = await app.request('/studio');
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toMatch(/^Basic/);
    expect(render).not.toHaveBeenCalled();
  });

  it('refuses a wrong password', async () => {
    const res = await setup().app.request('/studio', {
      headers: { authorization: basic('joe', 'wrong') },
    });
    expect(res.status).toBe(401);
  });

  it('opens /studio with the password', async () => {
    const res = await setup().app.request('/studio', {
      headers: { authorization: basic('joe', env.STUDIO_PASSWORD) },
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Studio');
  });

  it('opens the studio API with the bearer token of the skill', async () => {
    const res = await setup().app.request('/studio/api/whoami', {
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('refuses to start when a secret is missing', () => {
    expect(() =>
      createServer({
        render: setup().render,
        repo: setup().repo,
        env: { STUDIO_PASSWORD: '', STUDIO_API_TOKEN: 'x' },
      }),
    ).toThrow(/STUDIO_PASSWORD/);
  });

  it('gives the home page the stops, grouped by city', async () => {
    const { app, render } = setup();
    await app.request('/');
    const props = render.mock.calls[0]![0].props;
    expect(props['latest']).toMatchObject({ slug: 'le-k' });
    expect(props['cities']).toMatchObject([{ city: 'Montréal', count: 1 }]);
    expect(props['pins']).toMatchObject([
      { slug: 'le-k', lat: 45.52, lng: -73.58 },
    ]);
  });

  it('gives a stop page its stop at the old URL', async () => {
    const { app, render, getStop } = setup();
    const res = await app.request('/coffee/le-k/');
    expect(res.status).toBe(200);
    expect(getStop).toHaveBeenCalledWith('le-k');
    expect(render.mock.calls[0]![0].props['stop']).toMatchObject({
      title: 'Le K',
    });
  });

  it('decodes a percent-encoded old slug', async () => {
    const { app, getStop } = setup();
    await app.request('/coffee/caf%C3%A9-x/');
    expect(getStop).toHaveBeenCalledWith('café-x');
  });

  it('redirects a stop URL with no slash at the end', async () => {
    const res = await setup().app.request('/coffee/le-k');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/coffee/le-k/');
  });

  it('answers 404 for an unknown stop', async () => {
    const { app, render } = setup();
    const res = await app.request('/coffee/nope/');
    expect(res.status).toBe(404);
    expect(render.mock.calls[0]![0].props['stop']).toBeNull();
  });

  it('answers 404 for a page that does not exist', async () => {
    const res = await setup().app.request('/no/such/page');
    expect(res.status).toBe(404);
  });
});
