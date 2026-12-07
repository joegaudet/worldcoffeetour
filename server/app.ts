// The Hono server: reader pages through Veneer, the studio behind simple auth, and /health.
import { Hono } from 'hono';
import { basicAuth } from 'hono/basic-auth';
import { bearerAuth } from 'hono/bearer-auth';
import { some } from 'hono/combine';
import { createVeneer } from '@veneer-ts/hono';
import type { Render } from '@veneer-ts/ssr';
import { groupByCity, toPins, type Repo } from './data';

export interface Env {
  STUDIO_PASSWORD?: string;
  STUDIO_API_TOKEN?: string;
}

export interface ServerOptions {
  render: Render;
  repo: Repo;
  env: Env;
  /** Tags of the browser build, from the Vite manifest. */
  assets?: { styles?: string[]; scripts?: string[] };
}

function required(env: Env, name: keyof Env): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function createServer({ render, repo, env, assets }: ServerOptions) {
  const password = required(env, 'STUDIO_PASSWORD');
  const token = required(env, 'STUDIO_API_TOKEN');
  const veneer = createVeneer({ render, lang: 'en', assets, fallback: false });

  const app = new Hono();

  app.get('/health', (c) => c.json({ ok: true }));

  // The studio: Joe's password (HTTP Basic) in a browser, or the token of the review skill.
  app.use(
    '/studio/*',
    some(
      bearerAuth({ token }),
      basicAuth({ username: 'joe', password, realm: 'Studio' }),
    ),
  );
  app.use('/studio', basicAuth({ username: 'joe', password, realm: 'Studio' }));
  app.get('/studio/api/whoami', (c) => c.json({ ok: true }));
  // shortcut: a placeholder until the studio editor (WI-6).
  app.get('/studio', (c) => c.text('Studio: the editor comes in WI-6.'));

  // The reader pages. The old site's stop URLs (/coffee/<slug>/) stay the same.
  app.get('/', async (c) => {
    const stops = await repo.listStops();
    return veneer.render(c, {
      latest: stops[0] ?? null,
      total: stops.length,
      cities: groupByCity(stops),
      pins: toPins(stops),
    });
  });
  app.get('/coffee/:slug{.+[^/]$}', (c) =>
    c.redirect(`${new URL(c.req.url).pathname}/`, 301),
  );
  app.get('/coffee/:slug/', async (c) => {
    const stop = await repo.getStop(c.req.param('slug'));
    return veneer.render(c, { stop }, stop ? {} : { status: 404 });
  });

  // Each other path is the not-found page of the app.
  app.get('*', (c) => veneer.render(c, {}, { status: 404 }));

  return app;
}
