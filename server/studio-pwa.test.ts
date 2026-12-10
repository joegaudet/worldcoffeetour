// The studio as an app on the phone (a PWA): the manifest, its icons, and the links in the
// studio pages, the sign-in page too (iOS adds to the home screen the page that shows).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createServer } from './app';
import { memoryStore } from './community-store';

const env = {
  STUDIO_PASSWORD: 'pw-for-tests',
  STUDIO_API_TOKEN: 'token-for-tests',
  IP_HASH_SALT: 'salt-for-tests',
  STUDIO_SESSION_SECRET: 'session-secret-for-tests',
};

const app = () =>
  createServer({
    render: () => Promise.reject(new Error('no reader pages here')),
    env,
    repo: { loadTour: () => Promise.resolve([]) },
    store: memoryStore(),
  });

const APP_TAGS = [
  '<link rel="manifest" href="/studio.webmanifest">',
  '<meta name="theme-color" content="#0a0a0a">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Studio">',
];

describe('the studio as an app', () => {
  it('the manifest opens the studio full screen, with the stamp icons', () => {
    const manifest = JSON.parse(
      readFileSync('public/studio.webmanifest', 'utf8'),
    ) as {
      scope: string;
      start_url: string;
      display: string;
      orientation?: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    // A locked orientation gives the page wrong turn angles on the iPhone Duo.
    expect(manifest.orientation).toBeUndefined();
    expect(manifest).toMatchObject({
      scope: '/studio/',
      start_url: '/studio/',
      display: 'standalone',
    });
    const sizes = manifest.icons.map((i) => `${i.sizes} ${i.purpose ?? 'any'}`);
    expect(sizes).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    for (const icon of manifest.icons)
      expect(existsSync(`public${icon.src}`), icon.src).toBe(true);
  });

  it('the sign-in page links the manifest', async () => {
    const html = await (await app().request('/studio/login')).text();
    for (const tag of APP_TAGS) expect(html).toContain(tag);
  });

  it('the studio pages link the manifest', async () => {
    const res = await app().request('/studio', {
      headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
    });
    const html = await res.text();
    for (const tag of APP_TAGS) expect(html).toContain(tag);
  });
});

describe('the studio while it loads', () => {
  const shell = async () =>
    (
      await app().request('/studio', {
        headers: { authorization: `Bearer ${env.STUDIO_API_TOKEN}` },
      })
    ).text();

  it('shows the stamp in the middle of the screen until the app draws', async () => {
    const html = await shell();
    expect(html).toContain('data-testid="studio-boot"');
    expect(html).toMatch(
      /<div id="studio-boot"[^>]*>\s*<svg[^>]*class="stamp"/,
    );
  });

  it('covers the whole screen, the system strip of the iPhone Duo too', async () => {
    const html = await shell();
    // Joinery's shell needs this viewport, or iOS makes the page smaller.
    expect(html).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, shrink-to-fit=no, viewport-fit=cover">',
    );
    // The head script gives the sizes before the first paint.
    expect(html).toMatch(/<head>.*--jn-shell-strip.*<\/head>/s);
    // A fixed element does not paint in the strip, and is in the middle of the page only.
    expect(html).not.toMatch(/#studio-boot\{position:fixed/);
    expect(html).toContain('var(--jn-shell-strip,0px)');
  });

  it('has a plain background, not the gradient of the site', async () => {
    const html = await shell();
    expect(html).toMatch(/html,\s*body\s*\{\s*background:\s*var\(--background/);
  });
});
