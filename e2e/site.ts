// The whole site for the Playwright tests: the real server, the real Ember render of the reader
// pages and the built assets, with stores in memory. No database, no Instagram, no AI.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { render } from '../app/ssr';
import type { TourStop } from '../app/utils/tour';
import { createServer, type ServerOptions } from '../server/app';
import { memoryStore, type CommentState } from '../server/community-store';
import type { PostsStore } from '../server/posts-store';
import { PASSWORD, TOKEN } from './constants';

export interface SeedComment {
  /** The slug of the stop. */
  stop: string;
  name: string;
  body: string;
  state: CommentState;
}

export interface Site {
  port: number;
  /** The stops of the reader pages. */
  stops: TourStop[];
  /** The posts of the studio. */
  posts: PostsStore;
  comments?: SeedComment[];
  suggestions?: { name: string; city: string; order: string }[];
  interviewer?: ServerOptions['interviewer'];
  /** Writes the copy of a capture. Without it, the polish is off. */
  narrator?: ServerOptions['narrator'];
}

/** Starts the site, and gives back when it listens. */
export async function serveSite(site: Site): Promise<void> {
  const store = memoryStore({
    posts: site.stops.map(({ slug, title }) => ({
      id: slug,
      slug,
      title,
      status: 'published' as const,
    })),
  });
  // All the specs sign in from one address. The limit has its own test (server/studio-auth.test.ts).
  store.rateHit = () => Promise.resolve(null);
  for (const { stop, name, body, state } of site.comments ?? []) {
    const { id } = await store.addComment({ postId: stop, name, body });
    await store.setCommentState(id, state);
  }
  for (const suggestion of site.suggestions ?? [])
    await store.addSuggestion({ ...suggestion, ipHash: 'seed' });

  const server = createServer({
    render,
    env: {
      STUDIO_PASSWORD: PASSWORD,
      STUDIO_API_TOKEN: TOKEN,
      IP_HASH_SALT: 'salt',
      STUDIO_SESSION_SECRET: 'secret',
    },
    repo: { loadTour: () => Promise.resolve(site.stops) },
    store,
    posts: site.posts,
    ...(site.interviewer ? { interviewer: site.interviewer } : {}),
    ...(site.narrator ? { narrator: site.narrator } : {}),
    assets: {
      styles: ['/scribe-palette.css', '/app.css'],
      scripts: ['/islands/client.js'],
    },
  });
  const app = new Hono();
  app.use('/*', serveStatic({ root: '.vercel/output/static' }));
  app.route('/', server);
  await new Promise<void>((ready) =>
    serve({ fetch: app.fetch, port: site.port }, () => ready()),
  );
  console.log(`The test site is on ${site.port}.`);
}
