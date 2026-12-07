import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApi } from './api';
import { memoryStore } from './community-store';

const salt = 'salt-for-tests';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

function setup() {
  let now = new Date('2026-12-07T12:00:00Z');
  const store = memoryStore({
    now: () => now,
    posts: [
      { id: 'p1', slug: 'le-k', title: 'Le K', status: 'published' },
      { id: 'p2', slug: 'draft-cafe', title: 'Draft', status: 'draft' },
    ],
  });
  const app = createApi({ store, salt });
  const post = (path: string, body: unknown, headers = {}) =>
    app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
  };
  return { app, store, post, advance };
}

const good = { name: '  Ana  ', body: ' Great cortado. ', website: '' };

it('needs a salt, so that the IP hash is not easy to reverse', () => {
  expect(() => createApi({ store: memoryStore(), salt: '' })).toThrow();
});

describe('GET /comments/:slug', () => {
  it('lists only approved comments of a published post, oldest first', async () => {
    const { app, store, advance } = setup();
    const a = await store.addComment({ postId: 'p1', name: 'A', body: 'one' });
    advance(1000);
    const b = await store.addComment({ postId: 'p1', name: 'B', body: 'two' });
    await store.addComment({ postId: 'p1', name: 'C', body: 'pending' });
    const r = await store.addComment({ postId: 'p1', name: 'R', body: 'gone' });
    await store.setCommentState(b.id, 'approved');
    await store.setCommentState(a.id, 'approved');
    await store.setCommentState(r.id, 'removed');

    const res = await app.request('/comments/le-k');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      comments: [
        { id: a.id, name: 'A', body: 'one', createdAt: a.createdAt },
        { id: b.id, name: 'B', body: 'two', createdAt: b.createdAt },
      ],
    });
  });

  it('answers 404 for an unknown or unpublished post', async () => {
    const { app } = setup();
    for (const slug of ['nope', 'draft-cafe']) {
      const res = await app.request(`/comments/${slug}`);
      expect(res.status).toBe(404);
      expect(await res.json()).toHaveProperty('error');
    }
  });
});

describe('POST /comments/:slug', () => {
  it('stores a trimmed pending comment and answers 201', async () => {
    const { post, store } = setup();
    const res = await post('/comments/le-k', good);
    expect(res.status).toBe(201);
    const { comment } = (await res.json()) as {
      comment: Record<string, string>;
    };
    expect(comment).toMatchObject({
      name: 'Ana',
      body: 'Great cortado.',
      state: 'pending',
    });
    expect(comment['id']).toBeTruthy();
    expect(comment['createdAt']).toBe('2026-12-07T12:00:00.000Z');
    expect(store.comments).toHaveLength(1);
    expect(store.comments[0]).toMatchObject({ postId: 'p1', state: 'pending' });
  });

  it('answers 201 to a honeypot post and stores nothing', async () => {
    const { post, store } = setup();
    const res = await post('/comments/le-k', { ...good, website: 'spam.biz' });
    expect(res.status).toBe(201);
    expect(await res.json()).toHaveProperty('comment.state', 'pending');
    expect(store.comments).toHaveLength(0);
    expect(store.events).toHaveLength(0);
  });

  it('answers 422 with the field errors', async () => {
    const { post, store } = setup();
    const res = await post('/comments/le-k', { name: '   ', body: '' });
    expect(res.status).toBe(422);
    const { errors } = (await res.json()) as { errors: object };
    expect(Object.keys(errors).sort()).toEqual(['body', 'name']);

    const long = await post('/comments/le-k', {
      name: 'x'.repeat(81),
      body: 'y'.repeat(1001),
    });
    expect(long.status).toBe(422);
    // 80 emoji are 80 characters for Postgres, not 160.
    const emoji = await post('/comments/le-k', {
      name: '☕'.repeat(80),
      body: 'ok',
    });
    expect(emoji.status).toBe(201);
    expect(store.events).toHaveLength(1);
  });

  it('answers 422 to a body that is not JSON', async () => {
    const { app } = setup();
    const res = await app.request('/comments/le-k', {
      method: 'POST',
      body: 'not json',
    });
    expect(res.status).toBe(422);
  });

  it('answers 404 for an unknown or unpublished post', async () => {
    const { post, store } = setup();
    expect((await post('/comments/nope', good)).status).toBe(404);
    expect((await post('/comments/draft-cafe', good)).status).toBe(404);
    expect(store.events).toHaveLength(0);
  });

  it('stores only the salted hash of the first forwarded IP', async () => {
    const { post, store } = setup();
    await post('/comments/le-k', good, {
      'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1',
    });
    expect(store.events[0]?.ipHash).toBe(sha(salt + '1.2.3.4'));
    expect(JSON.stringify(store)).not.toContain('1.2.3.4');

    await post('/comments/le-k', good, { 'x-real-ip': '5.6.7.8' });
    expect(store.events[1]?.ipHash).toBe(sha(salt + '5.6.7.8'));
    await post('/comments/le-k', good);
    expect(store.events[2]?.ipHash).toBe(sha(salt + 'unknown'));
  });

  it('allows 5 posts per IP in a rolling hour, then answers 429', async () => {
    const { post, advance } = setup();
    const ip = { 'x-forwarded-for': '1.2.3.4' };
    for (let i = 0; i < 5; i++) {
      expect((await post('/comments/le-k', good, ip)).status).toBe(201);
      advance(10 * 60_000);
    }
    // The first post was 50 minutes ago, so it leaves the window in 10 minutes.
    const res = await post('/comments/le-k', good, ip);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('600');
    // An other IP is not limited.
    const other = { 'x-forwarded-for': '9.9.9.9' };
    expect((await post('/comments/le-k', good, other)).status).toBe(201);

    advance(10 * 60_000);
    expect((await post('/comments/le-k', good, ip)).status).toBe(201);
  });
});

describe('POST /suggestions', () => {
  const tip = { name: ' Kafé ', city: ' Oslo ', order: ' cortado ' };

  it('stores a trimmed suggestion and answers 201', async () => {
    const { post, store } = setup();
    const res = await post('/suggestions', { ...tip, website: '' });
    expect(res.status).toBe(201);
    const { suggestion } = (await res.json()) as {
      suggestion: Record<string, string>;
    };
    expect(suggestion).toMatchObject({
      name: 'Kafé',
      city: 'Oslo',
      order: 'cortado',
      createdAt: '2026-12-07T12:00:00.000Z',
    });
    expect(store.suggestions).toHaveLength(1);
    expect(store.suggestions[0]?.ipHash).toBe(sha(salt + 'unknown'));
  });

  it('accepts an empty city and order', async () => {
    const { post } = setup();
    expect((await post('/suggestions', { name: 'Kafé' })).status).toBe(201);
  });

  it('answers 201 to a honeypot post and stores nothing', async () => {
    const { post, store } = setup();
    const res = await post('/suggestions', { ...tip, website: 'x' });
    expect(res.status).toBe(201);
    expect(await res.json()).toHaveProperty('suggestion.name', 'Kafé');
    expect(store.suggestions).toHaveLength(0);
  });

  it('answers 422 with the field errors', async () => {
    const { post } = setup();
    const res = await post('/suggestions', {
      name: '',
      city: 'c'.repeat(121),
      order: 'o'.repeat(301),
    });
    expect(res.status).toBe(422);
    const { errors } = (await res.json()) as { errors: object };
    expect(Object.keys(errors).sort()).toEqual(['city', 'name', 'order']);
  });

  it('counts its rate limit apart from comments', async () => {
    const { post } = setup();
    for (let i = 0; i < 5; i++) await post('/comments/le-k', good);
    for (let i = 0; i < 5; i++)
      expect((await post('/suggestions', tip)).status).toBe(201);
    const res = await post('/suggestions', tip);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('3600');
  });
});
