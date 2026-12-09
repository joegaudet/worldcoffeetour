// The CMS of the studio: archive and restore, delete, and the calendar of the posts.
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { createStudioApi } from './studio-api';
import { memoryPosts, type PostRow } from './posts-store';

const host = 'store.public.blob.vercel-storage.com';
const blob = (name: string) => `https://${host}/posts/p/${name}`;

const row = (over: Partial<PostRow> = {}): PostRow => ({
  id: 'p',
  slug: 'p',
  title: 'Pace Coffee',
  caption: 'On point #worldcoffeetour',
  status: 'draft',
  rating: '5',
  visited: '2026-12-08',
  cafe: 'Pace Coffee',
  city: 'Santiago',
  country: 'Chile',
  photos: 0,
  cover: null,
  hasStory: true,
  pinned: true,
  ...over,
});

function setup(rows: PostRow[] = [row()], base = `https://${host}`) {
  const posts = memoryPosts(rows);
  const removed: string[] = [];
  const files = {
    base,
    token: () => Promise.resolve('t'),
    remove: vi.fn((url: string) => {
      removed.push(url);
      return Promise.resolve();
    }),
    copy: () => Promise.reject(new Error('no')),
  };
  const changed = vi.fn();
  const app = new Hono()
    .use(async (c, next) => {
      c.set('principal', {
        id: 'joe',
        kind: 'user',
        roles: ['owner'],
        attributes: {},
      });
      c.set('user', null);
      await next();
    })
    .route('/', createStudioApi({ posts, files, onChange: changed }));
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { posts, send, removed, changed };
}

type Shown = { post: { status: string } };

describe('archive and restore', () => {
  it('archives a draft, and restores it to a draft', async () => {
    const { send } = setup();
    const archived = await send('POST', '/posts/p/status', { to: 'archived' });
    expect(archived.status).toBe(200);
    expect(((await archived.json()) as Shown).post.status).toBe('archived');
    const back = await send('POST', '/posts/p/status', { to: 'draft' });
    expect(((await back.json()) as Shown).post.status).toBe('draft');
  });
});

describe('delete', () => {
  it('deletes a draft with its photos and voice takes in Blob', async () => {
    const { send, removed, changed } = setup();
    await send('POST', '/posts/p/photos', {
      url: blob('1.jpg'),
      width: 10,
      height: 10,
    });
    await send('POST', '/posts/p/narrations', {
      url: blob('voice.m4a'),
      media_type: 'audio/mp4',
    });
    const res = await send('DELETE', '/posts/p');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 'p' });
    expect((await send('GET', '/posts/p')).status).toBe(404);
    expect(removed.sort()).toEqual([blob('1.jpg'), blob('voice.m4a')]);
    expect(changed).toHaveBeenCalled();
  });

  it('deletes the files of a post in the bucket too', async () => {
    const SITE = 'https://worldcoffeetour.com/photos';
    const { send, removed } = setup([row()], SITE);
    await send('POST', '/posts/p/photos', {
      url: `${SITE}/posts/p/1-ab.jpg`,
      width: 10,
      height: 10,
    });
    expect((await send('DELETE', '/posts/p')).status).toBe(200);
    expect(removed).toEqual([`${SITE}/posts/p/1-ab.jpg`]);
  });

  it('deletes an archived post', async () => {
    const { send } = setup([row({ status: 'archived' })]);
    expect((await send('DELETE', '/posts/p')).status).toBe(200);
  });

  it('refuses to delete a published post: unpublish it first', async () => {
    const { send } = setup([row({ status: 'published' })]);
    const res = await send('DELETE', '/posts/p');
    expect(res.status).toBe(409);
    expect((await send('GET', '/posts/p')).status).toBe(200);
  });

  it('answers 404 for no such post', async () => {
    expect((await setup().send('DELETE', '/posts/none')).status).toBe(404);
  });
});

describe('the calendar', () => {
  type Entry = { id: string; date: string; kind: string; status: string };

  it('gives the visits and the scheduled posts of the range, by date', async () => {
    const { send, posts } = setup([
      row({ id: 'a', slug: 'a', visited: '2026-11-30', status: 'published' }),
      row({ id: 'b', slug: 'b', visited: '2026-12-03', status: 'published' }),
      row({ id: 'c', slug: 'c', visited: '2026-12-20' }),
      row({ id: 'd', slug: 'd', visited: '2026-12-01' }),
    ]);
    await posts.schedule('d', '2026-12-24T15:00:00.000Z');
    const res = await send('GET', '/calendar?from=2026-12-01&to=2026-12-31');
    expect(res.status).toBe(200);
    const { entries } = (await res.json()) as { entries: Entry[] };
    expect(entries.map((e) => [e.id, e.date, e.kind])).toEqual([
      ['b', '2026-12-03', 'visit'],
      ['c', '2026-12-20', 'visit'],
      ['d', '2026-12-24', 'scheduled'],
    ]);
  });

  it('refuses a range that is not two dates', async () => {
    const { send } = setup();
    expect((await send('GET', '/calendar?from=soon&to=later')).status).toBe(
      400,
    );
  });
});
