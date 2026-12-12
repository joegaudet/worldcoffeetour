// The studio for the Playwright tests: the real server and the built assets, with stores in
// memory. No database, no Instagram, no AI: the Interviewer of one draft has a script. A bearer
// token signs in.
import './raw-md.cjs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import type { ProviderChunk } from '@foreman-ts/protocol';
import { Hono } from 'hono';
import { createServer } from '../server/app';
import { memoryStore } from '../server/community-store';
import { createInterviewer } from '../server/interviewer';
import { memoryPosts, type PostRow } from '../server/posts-store';

export const TOKEN = 'e2e-token';
const PORT = Number(process.env['E2E_PORT'] ?? 8798);

/** The draft that has an Interviewer. The other drafts have none, as on a host with no model. */
export const ASKED = 'p4';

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
    photos: i === 0 || `p${i + 1}` === ASKED ? 1 : 0,
    cover: null,
    hasStory: false,
    pinned: true,
  };
});

const posts = memoryPosts(rows);

/** One long question: the Ask view must scroll on the closed Duo. */
const QUESTION = {
  photoId: `${ASKED}-photo-1`,
  question: 'Is this stop a cafe?',
  why: 'The photo shows closet doors and a bed, not a cafe. The narration says "not really a cafe" and talks only about button spacing. The record has no name, place or drink, so the reader cannot tell where this stop is.',
  options: [
    'A cafe, I just have not got to the coffee yet',
    'This is a test capture, not a real stop',
    'My own room, not a cafe',
    'Somewhere else, I will say it in my own words',
    'A hotel room, and the coffee comes from the lobby',
    'I do not know yet, ask me again after the coffee',
  ],
  kind: 'like',
};

let calls = 0;
const interviewer = createInterviewer({
  posts,
  secret: 'secret',
  readPhoto: () => Promise.resolve(null),
  // The script: a question, then a short answer after the result of the tool.
  provider: {
    name: 'script',
    stream(request) {
      const asked = JSON.stringify(request.messages.at(-1) ?? '').includes(
        'tool-result',
      );
      const chunks: ProviderChunk[] = asked
        ? [
            { type: 'text-delta', text: 'ok' },
            { type: 'finish', reason: 'stop' },
          ]
        : [
            {
              type: 'tool-call',
              id: `ask-${++calls}`,
              name: 'ask',
              arguments: QUESTION,
            },
            { type: 'finish', reason: 'tool-use' },
          ];
      return (async function* () {
        await Promise.resolve();
        yield* chunks;
      })();
    },
  },
});

const studio = createServer({
  interviewer: {
    ...interviewer,
    open: (post, user) =>
      post === ASKED
        ? interviewer.open(post, user)
        : Promise.reject(new Error('This draft has no Interviewer.')),
  },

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
  posts,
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
