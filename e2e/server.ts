// The studio for the Playwright tests: the real server and the built assets, with stores in
// memory. No database, no Instagram, no AI. A bearer token signs in.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createServer } from '../server/app';
import { memoryStore } from '../server/community-store';
import { memoryPosts, type PostRow } from '../server/posts-store';

export const TOKEN = 'e2e-token';
const PORT = Number(process.env['E2E_PORT'] ?? 8798);

const CITIES = ['Toronto', 'Mexico City', 'Lisbon', 'Tokyo'];
/** Forty posts: each third one is a draft that still needs something. The cafes come from them. */
const rows: PostRow[] = Array.from({ length: 40 }, (_, i) => {
  const draft = i % 3 === 0;
  return {
    id: `p${i + 1}`,
    slug: `cafe-${i + 1}`,
    title: `Cafe ${i + 1}`,
    caption: `The caption of cafe ${i + 1}.`,
    status: draft ? 'draft' : 'published',
    rating: draft ? null : String((i % 5) + 1),
    visited: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
    // One long name: a row must cut it, and not make the page wider.
    cafe:
      i === 2
        ? 'Amazing stop on the Whistler road, with a rocket of a cortado'
        : `Cafe ${i + 1}`,
    city: CITIES[i % CITIES.length]!,
    country: 'Canada',
    // The first post has one photo: a capture of it can open the Talk step.
    photos: i === 0 ? 1 : 0,
    cover: null,
    hasStory: false,
    pinned: true,
  };
});

const studio = createServer({
  render: () =>
    Promise.reject(new Error('The test server has no reader pages.')),
  env: {
    STUDIO_PASSWORD: 'pw',
    STUDIO_API_TOKEN: TOKEN,
    IP_HASH_SALT: 'salt',
    STUDIO_SESSION_SECRET: 'secret',
  },
  repo: { loadTour: () => Promise.resolve([]) },
  store: memoryStore(),
  posts: memoryPosts(rows),
  assets: {
    styles: ['/scribe-palette.css', '/app.css'],
    scripts: ['/islands/client.js'],
  },
});

const app = new Hono();
app.use('/*', serveStatic({ root: '.vercel/output/static' }));
app.route('/', studio);
serve({ fetch: app.fetch, port: PORT }, () =>
  console.log(`The test studio is on ${PORT}.`),
);
