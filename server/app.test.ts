import { describe, expect, it, vi } from 'vitest';
import { createServer } from './app';
import type { Repo } from './data';
import type { TourStop } from '../app/utils/tour';
import { memoryStore } from './community-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};

const stop = (over: Partial<TourStop>): TourStop => ({
  slug: 'le-k',
  title: 'Le K',
  rating: '4',
  visited: '2026-07-27',
  caption: 'Beautiful cafe in an old building.',
  city: 'Montréal',
  country: 'Canada',
  continent: 'North America',
  lat: 45.52,
  lng: -73.58,
  ig: null,
  storyHtml: null,
  photos: [],
  ...over,
});
const STOPS = [
  stop({}),
  stop({
    slug: 'café-x',
    title: 'Café X',
    city: 'Paris',
    country: 'France',
    continent: 'Europe',
    visited: '2025-05-01',
  }),
];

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
  const loadTour = vi.fn(() => Promise.resolve(STOPS));
  const repo = { loadTour } as unknown as Repo;
  return {
    render,
    repo,
    loadTour,
    app: createServer({ render, env, repo, store: memoryStore() }),
  };
}

const propsOf = (render: ReturnType<typeof setup>['render']) =>
  render.mock.calls[0]![0].props;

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

  it('serves the comments API with no auth', async () => {
    const res = await setup().app.request('/api/comments/le-k');
    expect(res.status).not.toBe(401);
  });

  it('opens the studio API with the bearer token of the skill', async () => {
    const res = await setup().app.request('/studio/api/whoami', {
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, user: null });
  });

  it('refuses to start when a secret is missing', () => {
    expect(() =>
      createServer({
        render: setup().render,
        repo: setup().repo,
        store: memoryStore(),
        env: { STUDIO_PASSWORD: '', STUDIO_API_TOKEN: 'x', IP_HASH_SALT: 'x' },
      }),
    ).toThrow(/STUDIO_PASSWORD/);
  });

  it('gives every page the whole tour as props', async () => {
    const { app, render } = setup();
    await app.request('/about');
    expect(propsOf(render)['tour']).toEqual(STOPS);
  });

  it('loads the tour one time for many pages (cache)', async () => {
    const { app, loadTour } = setup();
    await app.request('/');
    await app.request('/about');
    expect(loadTour).toHaveBeenCalledOnce();
  });

  it.each([
    ['/', 200],
    ['/about', 200],
    ['/coffee/le-k/', 200],
    ['/coffee/caf%C3%A9-x/', 200],
    ['/coffee/nope/', 404],
    ['/region/europe', 200],
    ['/region/atlantis', 404],
    ['/city/montreal-canada', 200],
    ['/city/nowhere', 404],
    ['/trip/montreal-2026-07', 200],
    ['/trip/nope', 404],
    ['/no/such/page', 404],
  ])('answers %s with %i', async (path, status) => {
    const res = await setup().app.request(path);
    expect(res.status).toBe(status);
  });

  it('redirects a stop URL with no slash at the end', async () => {
    const res = await setup().app.request('/coffee/le-k');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/coffee/le-k/');
  });

  it('sets the theme before the first paint (a script in the head)', async () => {
    const res = await setup().app.request('/');
    expect(await res.text()).toMatch(/<script>[^<]*wct-theme[^<]*<\/script>/);
  });

  it('gives link previews the logo card (Open Graph and Twitter)', async () => {
    const html = await (await setup().app.request('/')).text();
    expect(html).toContain(
      '<meta property="og:image" content="https://worldcoffeetour.com/og.png">',
    );
    expect(html).toContain('<meta property="og:image:width" content="1200">');
    expect(html).toContain(
      '<meta property="og:title" content="World Coffee Tour">',
    );
    expect(html).toContain(
      '<meta property="og:site_name" content="World Coffee Tour">',
    );
    expect(html).toContain(
      '<meta name="twitter:card" content="summary_large_image">',
    );
    expect(html).toMatch(/<meta property="og:description" content="[^"]+">/);
  });

  it('gives the link preview of a stop its title, place, words and first photo', async () => {
    const { app, loadTour } = setup();
    loadTour.mockResolvedValue([
      stop({
        title: 'Le "K" & Co',
        caption: `Beautiful cafe $& in an old building. ${'More words. '.repeat(30)}`,
        photos: ['https://photos.example/k.jpg?a=1&b=2', '/two.jpg'],
      }),
    ]);
    const html = await (await app.request('/coffee/le-k/')).text();
    expect(html).toContain(
      '<meta property="og:title" content="Le &quot;K&quot; &amp; Co, Montréal">',
    );
    expect(html).toContain(
      '<meta property="og:image" content="https://photos.example/k.jpg?a=1&amp;b=2">',
    );
    // The size and the words of the stamp card are not those of the photo.
    expect(html).not.toContain('og:image:width');
    expect(html).not.toContain('passport stamp"');
    const [, description] =
      /<meta property="og:description" content="([^"]+)">/.exec(html)!;
    expect(description).toMatch(/^Beautiful cafe \$&amp; in an old building\./);
    expect(description!.length).toBeLessThanOrEqual(210);
  });

  it('keeps the stamp card for a stop with no photo', async () => {
    const html = await (await setup().app.request('/coffee/le-k/')).text();
    expect(html).toContain(
      '<meta property="og:title" content="Le K, Montréal">',
    );
    expect(html).toContain('content="https://worldcoffeetour.com/og.png"');
    expect(html).toContain('og:image:width');
  });

  it('sends an address that is not valid text to the page for a wrong address', async () => {
    const { app } = setup();
    const res = await app.request('/coffee/%E0%A4%A/');
    expect(res.headers.get('location')).toBe('/not-found');
    expect((await app.request('/not-found')).status).toBe(404);
  });

  it('loads the tour again after a load that failed', async () => {
    const { app, loadTour } = setup();
    loadTour.mockRejectedValueOnce(new Error('The database sleeps.'));
    expect((await app.request('/')).status).toBe(500);
    expect((await app.request('/')).status).toBe(200);
  });

  it('links the stamp icons for the browser tab and the home screen', async () => {
    const html = await (await setup().app.request('/')).text();
    expect(html).toContain(
      '<link rel="icon" type="image/png" href="/icon-64.png">',
    );
    expect(html).toContain(
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    );
  });
});
