// The public JSON API: reader comments and cafe suggestions, with a honeypot and a rate limit.
import { createHash } from 'node:crypto';
import { Hono, type Context } from 'hono';
import type { CommunityStore, RateKind } from './community-store';

export interface ApiOptions {
  store: CommunityStore;
  /** The salt of the IP hash. The API stores no raw IP. */
  salt: string;
}

const LIMIT_PER_HOUR = 5;

type Fields = Record<string, unknown>;
const text = (fields: Fields, key: string) => {
  const value = fields[key];
  return typeof value === 'string' ? value.trim() : '';
};
// Count code points, as Postgres length() does.
const size = (value: string) => [...value].length;

/** Gives the error of each field that is not in its range. */
function check(rules: [string, string, number, number, string][]) {
  const errors: Record<string, string> = {};
  for (const [key, value, min, max, message] of rules) {
    if (size(value) < min || size(value) > max) errors[key] = message;
  }
  return Object.keys(errors).length ? errors : null;
}

export function createApi({ store, salt }: ApiOptions) {
  // Without a salt, an attacker can hash all IPv4 addresses and find the raw IP.
  if (!salt) throw new Error('The IP hash salt is not set');
  const app = new Hono();

  const readBody = (c: Context): Promise<Fields> =>
    c.req.json<Fields>().then(
      (value) => (value && typeof value === 'object' ? value : {}),
      () => ({}),
    );

  const ipHash = (c: Context) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip')?.trim() ||
      'unknown';
    return createHash('sha256')
      .update(salt + ip)
      .digest('hex');
  };

  /** Gives a 429 response when the IP is over the limit, else records the hit and gives null. */
  const limit = async (c: Context, hash: string, kind: RateKind) => {
    const retry = await store.rateHit(hash, kind, LIMIT_PER_HOUR);
    if (retry == null) return null;
    c.header('Retry-After', String(retry));
    return c.json({ error: 'Too many posts. Try again later.' }, 429);
  };

  const noPost = (c: Context) => c.json({ error: 'No such post.' }, 404);

  app.get('/comments/:slug', async (c) => {
    const postId = await store.publishedPostId(c.req.param('slug'));
    if (!postId) return noPost(c);
    return c.json({ comments: await store.approvedComments(postId) });
  });

  app.post('/comments/:slug', async (c) => {
    const fields = await readBody(c);
    const name = text(fields, 'name');
    const body = text(fields, 'body');
    // A bot fills the hidden field. Give it a normal answer and keep nothing.
    if (text(fields, 'website')) {
      const createdAt = new Date().toISOString();
      const fake = { id: crypto.randomUUID(), name, body, createdAt };
      return c.json({ comment: { ...fake, state: 'pending' } }, 201);
    }
    const errors = check([
      ['name', name, 1, 80, 'Enter a name of 1 to 80 characters.'],
      ['body', body, 1, 1000, 'Enter a comment of 1 to 1000 characters.'],
    ]);
    if (errors) return c.json({ errors }, 422);

    const postId = await store.publishedPostId(c.req.param('slug'));
    if (!postId) return noPost(c);
    const limited = await limit(c, ipHash(c), 'comment');
    if (limited) return limited;

    const comment = await store.addComment({ postId, name, body });
    return c.json({ comment: { ...comment, state: 'pending' } }, 201);
  });

  app.post('/suggestions', async (c) => {
    const fields = await readBody(c);
    const name = text(fields, 'name');
    const city = text(fields, 'city');
    const order = text(fields, 'order');
    if (text(fields, 'website')) {
      const createdAt = new Date().toISOString();
      const fake = { id: crypto.randomUUID(), name, city, order, createdAt };
      return c.json({ suggestion: fake }, 201);
    }
    const errors = check([
      ['name', name, 1, 120, 'Enter a cafe name of 1 to 120 characters.'],
      ['city', city, 0, 120, 'Enter a city of 120 characters or fewer.'],
      ['order', order, 0, 300, 'Enter an order of 300 characters or fewer.'],
    ]);
    if (errors) return c.json({ errors }, 422);

    const hash = ipHash(c);
    const limited = await limit(c, hash, 'suggestion');
    if (limited) return limited;

    const suggestion = await store.addSuggestion({
      name,
      city,
      order,
      ipHash: hash,
    });
    return c.json({ suggestion }, 201);
  });

  return app;
}
