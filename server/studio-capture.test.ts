// The routes of the cafe capture: media and voice takes, transcribe, polish, and the publish to
// Instagram and to the site.
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { createStudioApi, publishDue } from './studio-api';
import './studio-auth';
import { memoryPosts, type PostRow } from './posts-store';
import type { IgLedger } from './ig-sync';
import type { IgCall } from './ig-publish';
import type { Narrator } from './narrate';
import type { PhotoFiles } from './blob-files';
import { bucketFiles } from './bucket-files';

const host = 'store.public.blob.vercel-storage.com';
const blob = (name: string) => `https://${host}/posts/p/${name}`;

const row = (over: Partial<PostRow> = {}): PostRow => ({
  id: 'p',
  slug: 'p',
  title: 'Pace Coffee',
  caption: '',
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

const finished: IgCall = (tool, args) =>
  Promise.resolve(
    tool === 'INSTAGRAM_GET_POST_STATUS'
      ? { status_code: 'FINISHED' }
      : tool === 'INSTAGRAM_GET_IG_MEDIA'
        ? {
            id: args['ig_media_id'],
            permalink: 'https://www.instagram.com/p/abc/',
            timestamp: '2026-12-08T10:00:00+0000',
          }
        : {
            id: `c-${tool.length}-${typeof args['image_url'] === 'string' ? args['image_url'] : 'p'}`,
          },
  );

function setup({
  rows = [row()],
  call = finished,
  narrator,
  recordFails = 0,
  store,
}: {
  /** The photo store, in place of the Blob fake. */
  store?: PhotoFiles;
  rows?: PostRow[];
  call?: IgCall;
  narrator?: Narrator;
  /** The count of ledger writes that fail first. */
  recordFails?: number;
} = {}) {
  const posts = memoryPosts(rows);
  const recorded: { id: string; postId: string }[] = [];
  const ledger: IgLedger = {
    newest: () => Promise.resolve(null),
    known: (ids) =>
      Promise.resolve(
        new Set(ids.filter((id) => recorded.some((r) => r.id === id))),
      ),
    posted: (postId) => {
      const found = recorded.find((r) => r.postId === postId);
      return Promise.resolve(
        found ? { media: found.id, permalink: null } : null,
      );
    },
    record: (media, postId) => {
      if (recordFails-- > 0) return Promise.reject(new Error('Neon down'));
      recorded.push({ id: media.id, postId });
      return Promise.resolve();
    },
  };
  const files = {
    base: `https://${host}`,
    token: vi.fn((pathname: string, kind: string) =>
      Promise.resolve(`token:${kind}:${pathname}`),
    ),
    remove: vi.fn(() => Promise.resolve()),
    copy: () => Promise.reject(new Error('no')),
  };
  const publisher = { call, igUserId: 'ig-1', ledger };
  // The sign-in of app.ts sets the principal: here, the owner.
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
    .route(
      '/',
      createStudioApi({ posts, files: store ?? files, narrator, publisher }),
    );
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { app, posts, files, recorded, send, publisher };
}

const addMedia = (
  send: ReturnType<typeof setup>['send'],
  name: string,
  media_type: string,
  extra: Record<string, unknown> = {},
) =>
  send('POST', '/posts/p/photos', {
    url: blob(name),
    width: 10,
    height: 10,
    media_type,
    ...extra,
  });

describe('media of a capture', () => {
  it('gives an upload token of the kind that the client asks for', async () => {
    const { send, files } = setup();
    const res = await send('POST', '/posts/p/photos/token', {
      type: 'blob.generate-client-token',
      payload: {
        pathname: 'posts/p/voice-1.m4a',
        clientPayload: JSON.stringify({ kind: 'voice' }),
      },
    });
    expect(res.status).toBe(200);
    expect(files.token).toHaveBeenCalledWith('posts/p/voice-1.m4a', 'voice');
  });

  it('records a clip with its media type and its poster', async () => {
    const { send } = setup();
    const res = await addMedia(send, 'clip.mp4', 'video/mp4', {
      poster_url: blob('clip-poster.jpg'),
    });
    expect(res.status).toBe(201);
    const { post } = (await res.json()) as {
      post: { photos: { media_type: string; poster_url: string }[] };
    };
    expect(post.photos[0]).toMatchObject({
      media_type: 'video/mp4',
      poster_url: blob('clip-poster.jpg'),
    });
  });

  it('refuses a media type that is not a photo or a clip', async () => {
    const { send } = setup();
    expect((await addMedia(send, 'x.pdf', 'application/pdf')).status).toBe(400);
  });

  it('refuses a poster that is not in the folder of the post', async () => {
    const { send } = setup();
    const res = await addMedia(send, 'clip.mp4', 'video/mp4', {
      poster_url: 'https://evil.example/x.jpg',
    });
    expect(res.status).toBe(400);
  });
});

describe('voice takes', () => {
  const narrator = (): Narrator => ({
    transcribe: vi.fn(() =>
      Promise.resolve('Um, so the pour over was on point.'),
    ),
    polish: vi.fn(() =>
      Promise.resolve({
        caption: 'The pour over was on point @pacecoffeecl #worldcoffeetour',
        story: 'Right on the corner.',
        edits: [
          {
            kind: 'speech',
            before: 'Um, so the pour',
            after: 'The pour',
            reason: 'filler',
          },
        ],
        tone: { sounds_like_joe: true, notes: [] },
      }),
    ),
  });

  it('records a take, transcribes it, and keeps the media type', async () => {
    const n = narrator();
    const { send } = setup({ narrator: n });
    const made = await send('POST', '/posts/p/narrations', {
      url: blob('voice-1.m4a'),
      media_type: 'audio/mp4',
      duration_seconds: 42,
    });
    expect(made.status).toBe(201);
    const { post } = (await made.json()) as {
      post: { narrations: { id: string; status: string }[] };
    };
    const take = post.narrations[0]!;
    expect(take.status).toBe('uploaded');
    const res = await send('POST', `/posts/p/narrations/${take.id}/transcribe`);
    expect(res.status).toBe(200);
    expect(n.transcribe).toHaveBeenCalledWith(blob('voice-1.m4a'), 'audio/mp4');
    const after = (await res.json()) as {
      post: { narrations: { status: string; transcript: string }[] };
    };
    expect(after.post.narrations[0]).toMatchObject({
      status: 'transcribed',
      transcript: 'Um, so the pour over was on point.',
    });
  });

  it('marks a take failed when the transcription fails, so the studio can retry', async () => {
    const n = narrator();
    vi.mocked(n.transcribe).mockRejectedValueOnce(new Error('gateway down'));
    const { send } = setup({ narrator: n });
    const made = await send('POST', '/posts/p/narrations', {
      url: blob('voice-1.webm'),
      media_type: 'audio/webm',
    });
    const id = (
      (await made.json()) as { post: { narrations: { id: string }[] } }
    ).post.narrations[0]!.id;
    const res = await send('POST', `/posts/p/narrations/${id}/transcribe`);
    expect(res.status).toBe(502);
    const post = (await (await send('GET', '/posts/p')).json()) as {
      post: { narrations: { status: string }[] };
    };
    expect(post.post.narrations[0]!.status).toBe('failed');
  });

  it('refuses a take that is not audio', async () => {
    const { send } = setup({ narrator: narrator() });
    const res = await send('POST', '/posts/p/narrations', {
      url: blob('clip.mp4'),
      media_type: 'video/mp4',
    });
    expect(res.status).toBe(400);
  });

  it('polishes the transcripts, and adds the fixed checks and the revert marks', async () => {
    const n = narrator();
    const { send } = setup({ narrator: n });
    const made = await send('POST', '/posts/p/narrations', {
      url: blob('voice-1.m4a'),
      media_type: 'audio/mp4',
    });
    const id = (
      (await made.json()) as { post: { narrations: { id: string }[] } }
    ).post.narrations[0]!.id;
    await send('POST', `/posts/p/narrations/${id}/transcribe`);
    const res = await send('POST', '/posts/p/polish');
    expect(res.status).toBe(200);
    const out = (await res.json()) as {
      edits: { revertible: boolean }[];
      checks: { rule: string; ok: boolean }[];
    };
    expect(out.edits[0]!.revertible).toBe(true);
    expect(out.checks.every((c) => c.ok)).toBe(true);
    expect(vi.mocked(n.polish).mock.calls[0]![0]).toMatchObject({
      transcript: 'Um, so the pour over was on point.',
      cafe: { name: 'Pace Coffee' },
    });
  });

  it("gives the polish Joe's published reviews as the voice to match, the newest first", async () => {
    const n = narrator();
    const { send } = setup({
      narrator: n,
      rows: [
        row(),
        row({
          id: 'old',
          slug: 'old',
          status: 'published',
          visited: '2025-03-01',
          caption: 'Old one #worldcoffeetour',
        }),
        row({
          id: 'new',
          slug: 'new',
          status: 'published',
          visited: '2026-11-30',
          caption: 'New one #worldcoffeetour',
        }),
        row({
          id: 'draft',
          slug: 'draft',
          status: 'draft',
          caption: 'Not out yet',
        }),
      ],
    });
    const made = await send('POST', '/posts/p/narrations', {
      url: blob('voice-1.m4a'),
      media_type: 'audio/mp4',
    });
    const id = (
      (await made.json()) as { post: { narrations: { id: string }[] } }
    ).post.narrations[0]!.id;
    await send('POST', `/posts/p/narrations/${id}/transcribe`);
    await send('POST', '/posts/p/polish');
    const input = vi.mocked(n.polish).mock.calls[0]![0];
    expect(input.reviews.map((r) => r.caption)).toEqual([
      'New one #worldcoffeetour',
      'Old one #worldcoffeetour',
    ]);
  });

  it('polishes the words that Joe gives, with no take saved', async () => {
    const n = narrator();
    const { send } = setup({ narrator: n });
    const res = await send('POST', '/posts/p/polish', {
      transcript: 'So the pour over was on point.',
    });
    expect(res.status).toBe(200);
    expect(vi.mocked(n.polish).mock.calls[0]![0]).toMatchObject({
      transcript: 'So the pour over was on point.',
    });
  });

  it('gives a direction and the version before it to the polish', async () => {
    const n = narrator();
    const { send } = setup({ narrator: n });
    const res = await send('POST', '/posts/p/polish', {
      transcript: 'So the pour over was on point.',
      direction: 'Make it more lively',
      previous: { caption: 'On point', story: 'A corner cafe.' },
    });
    expect(res.status).toBe(200);
    expect(vi.mocked(n.polish).mock.calls[0]![0]).toMatchObject({
      direction: 'Make it more lively',
      previous: { caption: 'On point', story: 'A corner cafe.' },
    });
  });

  it('refuses a direction that is too long', async () => {
    const { send } = setup({ narrator: narrator() });
    const res = await send('POST', '/posts/p/polish', {
      transcript: 'On point.',
      direction: 'x'.repeat(1001),
    });
    expect(res.status).toBe(400);
  });

  it('turns a spoken direction into text, and deletes its audio', async () => {
    const n = narrator();
    const { send, files } = setup({ narrator: n });
    const res = await send('POST', '/posts/p/direction', {
      url: blob('direction-1.m4a'),
      media_type: 'audio/mp4',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      text: 'Um, so the pour over was on point.',
    });
    expect(files.remove).toHaveBeenCalledWith(blob('direction-1.m4a'));
  });

  it('refuses to take a voice take or a photo as a direction: the route deletes its file', async () => {
    const { send, files } = setup({ narrator: narrator() });
    const res = await send('POST', '/posts/p/direction', {
      url: blob('voice-1.m4a'),
      media_type: 'audio/mp4',
    });
    expect(res.status).toBe(400);
    expect(files.remove).not.toHaveBeenCalled();
  });

  it('refuses a spoken direction from outside the folder of the post', async () => {
    const { send } = setup({ narrator: narrator() });
    const res = await send('POST', '/posts/p/direction', {
      url: 'https://evil.example/x.m4a',
      media_type: 'audio/mp4',
    });
    expect(res.status).toBe(400);
  });

  it('asks again when the model gives back no caption and no story', async () => {
    const n = narrator();
    const good = await n.polish({} as never);
    vi.mocked(n.polish)
      .mockResolvedValueOnce({ ...good, caption: ' ', story: '' })
      .mockResolvedValueOnce(good);
    const { send } = setup({ narrator: n });
    const res = await send('POST', '/posts/p/polish', {
      transcript: 'On point.',
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { caption: string }).caption).toBe(
      good.caption,
    );
    expect(n.polish).toHaveBeenCalledTimes(3);
  });

  it('says so when the model gives back no caption twice', async () => {
    const n = narrator();
    const good = await n.polish({} as never);
    vi.mocked(n.polish).mockResolvedValue({ ...good, caption: '', story: '' });
    const { send } = setup({ narrator: n });
    const res = await send('POST', '/posts/p/polish', {
      transcript: 'On point.',
    });
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain(
      'no caption',
    );
  });

  it('refuses a polish with no transcript', async () => {
    const { send } = setup({ narrator: narrator() });
    expect((await send('POST', '/posts/p/polish')).status).toBe(409);
  });
});

describe('publish to Instagram and the site', () => {
  async function ready(
    over: Partial<PostRow> = {},
    call?: IgCall,
    recordFails = 0,
  ) {
    const s = setup({
      rows: [row(over)],
      ...(call ? { call } : {}),
      recordFails,
    });
    await s.send('PATCH', '/posts/p', {
      caption: 'On point @pacecoffeecl #worldcoffeetour',
    });
    await addMedia(s.send, '1.jpg', 'image/jpeg');
    await addMedia(s.send, '2.jpg', 'image/jpeg');
    return s;
  }

  async function publish(send: ReturnType<typeof setup>['send']) {
    let res = await send('POST', '/posts/p/publish');
    for (let i = 0; i < 50 && res.status === 202; i++) {
      await new Promise((r) => setTimeout(r, 1));
      res = await send('POST', '/posts/p/publish');
    }
    return res;
  }

  it('posts to Instagram, then publishes the post with the permalink', async () => {
    const { send } = await ready();
    const res = await publish(send);
    expect(res.status).toBe(200);
    const { post } = (await res.json()) as {
      post: { status: string; instagram: { permalink: string } };
    };
    expect(post.status).toBe('published');
    expect(post.instagram.permalink).toBe('https://www.instagram.com/p/abc/');
  });

  it('records the new media in the sync ledger, so the sync makes no second draft', async () => {
    const { send, recorded } = await ready();
    await publish(send);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.postId).toBe('p');
  });

  it('does not post an imported post again: the sync ledger knows it, and its old caption is fine', async () => {
    const call = vi.fn(finished);
    const { send, posts, recorded } = await ready({}, call);
    recorded.push({ id: 'from-instagram', postId: 'p' });
    await posts.update('p', { caption: 'A hidden gem' });
    const res = await send('POST', '/posts/p/publish');
    expect(res.status).toBe(200);
    expect(call).not.toHaveBeenCalled();
    expect(await posts.get('p')).toMatchObject({
      status: 'published',
      instagram: { media: 'from-instagram' },
    });
  });

  it('two publishes at the same time make one Instagram post', async () => {
    const slow: IgCall = async (tool, args) => {
      await new Promise((r) => setTimeout(r, 1));
      return finished(tool, args);
    };
    const call = vi.fn(slow);
    const { send } = await ready({}, call);
    const answers = await Promise.all([publish(send), publish(send)]);
    expect(answers.map((r) => r.status)).toEqual([200, 200]);
    const count = (tool: string) =>
      call.mock.calls.filter(([t]) => t === tool).length;
    expect(count('INSTAGRAM_POST_IG_USER_MEDIA')).toBe(2);
    expect(count('INSTAGRAM_CREATE_CAROUSEL_CONTAINER')).toBe(1);
    expect(count('INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH')).toBe(1);
  });

  it('does not publish again after a lost answer: Instagram can still be at work', async () => {
    const call = vi.fn<IgCall>((tool, args) =>
      tool === 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH'
        ? Promise.reject(new Error('The operation timed out.'))
        : finished(tool, args),
    );
    const { send } = await ready({}, call);
    const lost = await publish(send);
    expect(lost.status).toBe(502);
    expect(await lost.json()).toMatchObject({
      error: expect.stringContaining('10 minutes') as string,
    });
    expect((await send('POST', '/posts/p/publish')).status).toBe(202);
    expect(
      call.mock.calls.filter(
        ([t]) => t === 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
      ),
    ).toHaveLength(1);
  });

  it('keeps the claim after a lost answer, also when the database fails then', async () => {
    let lost = false;
    const call = vi.fn<IgCall>((tool, args) => {
      if (tool !== 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH')
        return finished(tool, args);
      lost = true;
      return Promise.reject(new Error('The operation timed out.'));
    });
    const { send, posts } = await ready({}, call);
    const save = posts.setInstagram.bind(posts);
    posts.setInstagram = (id, ig) =>
      lost ? Promise.reject(new Error('database down')) : save(id, ig);
    await publish(send);
    expect((await send('POST', '/posts/p/publish')).status).toBe(202);
    expect(
      call.mock.calls.filter(
        ([t]) => t === 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
      ),
    ).toHaveLength(1);
  });

  it('publishes the words of now: an edit after a failure makes the containers again', async () => {
    let down = true;
    const call = vi.fn<IgCall>((tool, args) =>
      down && tool === 'INSTAGRAM_GET_POST_STATUS'
        ? Promise.reject(new Error('down'))
        : finished(tool, args),
    );
    const { send } = await ready({}, call);
    await send('POST', '/posts/p/publish');
    down = false;
    await send('POST', '/posts/p/publish');
    await send('PATCH', '/posts/p', { caption: 'New words #worldcoffeetour' });
    expect((await publish(send)).status).toBe(200);
    const parents = call.mock.calls.filter(
      ([t]) => t === 'INSTAGRAM_CREATE_CAROUSEL_CONTAINER',
    );
    expect(parents.at(-1)![1]['caption']).toBe('New words #worldcoffeetour');
  });

  it('publishes the order of now: a new order after a failure makes the slides again', async () => {
    let down = true;
    const call = vi.fn<IgCall>((tool, args) =>
      down && tool === 'INSTAGRAM_GET_POST_STATUS'
        ? Promise.reject(new Error('down'))
        : finished(tool, args),
    );
    const { send, posts } = await ready({}, call);
    await send('POST', '/posts/p/publish');
    await send('POST', '/posts/p/publish');
    down = false;
    const photos = (await posts.get('p'))!.photos.toReversed();
    await send('PATCH', '/posts/p/photos', { order: photos.map((p) => p.id) });
    expect((await publish(send)).status).toBe(200);
    const slides = call.mock.calls
      .filter(([t]) => t === 'INSTAGRAM_POST_IG_USER_MEDIA')
      .map(([, args]) => args['image_url']);
    expect(slides.slice(-photos.length)).toEqual(photos.map((p) => p.url));
  });

  it('an archive while Instagram works stops the publish', async () => {
    const archive: { now?: () => Promise<unknown> } = {};
    const call = vi.fn<IgCall>(async (tool, args) => {
      if (
        tool === 'INSTAGRAM_GET_POST_STATUS' &&
        String(args['creation_id']).startsWith('c-35')
      )
        await archive.now?.();
      return finished(tool, args);
    });
    const { send, posts } = await ready({}, call);
    archive.now = () => posts.setStatus('p', 'archived');
    expect((await publish(send)).status).toBe(409);
    expect((await posts.get('p'))!.status).toBe('archived');
    expect(call.mock.calls.map(([t]) => t)).not.toContain(
      'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
    );
  });

  it('gives the claim back after a failure, so the next try works at once', async () => {
    let down = true;
    const { send } = await ready({}, (tool, args) =>
      down ? Promise.reject(new Error('down')) : finished(tool, args),
    );
    expect((await send('POST', '/posts/p/publish')).status).toBe(502);
    down = false;
    expect((await publish(send)).status).toBe(200);
  });

  it('checks the site blockers before any Instagram call', async () => {
    const call = vi.fn(finished);
    const { send } = await ready({ rating: null }, call);
    const res = await send('POST', '/posts/p/publish');
    expect(res.status).toBe(422);
    expect(call).not.toHaveBeenCalled();
  });

  it('refuses a caption that fails the voice checks, before any Instagram call', async () => {
    const call = vi.fn(finished);
    const { send } = await ready({}, call);
    await send('PATCH', '/posts/p', { caption: 'A hidden gem' });
    expect((await send('POST', '/posts/p/publish')).status).toBe(422);
    expect(call).not.toHaveBeenCalled();
  });

  it('does not post again after the post is on Instagram', async () => {
    const call = vi.fn(finished);
    const { send } = await ready({}, call);
    await publish(send);
    const calls = call.mock.calls.length;
    const res = await send('POST', '/posts/p/publish');
    expect(res.status).toBe(200);
    expect(call.mock.calls.length).toBe(calls);
  });

  it('writes the ledger on a retry when the first write failed, and only once', async () => {
    const call = vi.fn(finished);
    const { send, recorded } = await ready({}, call, 1);
    const first = await publish(send);
    expect(first.status).toBe(502);
    expect(recorded).toEqual([]);
    const calls = call.mock.calls.length;
    expect((await publish(send)).status).toBe(200);
    expect((await publish(send)).status).toBe(200);
    expect(recorded).toEqual([
      { id: expect.any(String) as string, postId: 'p' },
    ]);
    expect(call.mock.calls.length).toBe(calls);
  });
});

describe('publish later', () => {
  const at = '2026-12-10T18:00:00.000Z';
  const noPause = () => Promise.resolve();

  async function ready(over: Partial<PostRow> = {}, call?: IgCall) {
    const s = setup({ rows: [row(over)], ...(call ? { call } : {}) });
    await s.send('PATCH', '/posts/p', {
      caption: 'On point @pacecoffeecl #worldcoffeetour',
    });
    await addMedia(s.send, '1.jpg', 'image/jpeg');
    return s;
  }

  type Shown = {
    post: { publish_at: string | null; publish_error: string | null };
  };

  it('schedules a post that is ready, and a null time takes it off', async () => {
    const { send } = await ready();
    const res = await send('PUT', '/posts/p/schedule', { at });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Shown).post.publish_at).toBe(at);
    const off = await send('PUT', '/posts/p/schedule', { at: null });
    expect(((await off.json()) as Shown).post.publish_at).toBeNull();
  });

  it('refuses a time that is not a date', async () => {
    const { send } = await ready();
    expect(
      (await send('PUT', '/posts/p/schedule', { at: 'soon' })).status,
    ).toBe(400);
  });

  it('refuses to schedule what the publish would refuse: the blockers and the voice checks', async () => {
    const blocked = await ready({ rating: null });
    expect(
      (await blocked.send('PUT', '/posts/p/schedule', { at })).status,
    ).toBe(422);
    const { send } = await ready();
    await send('PATCH', '/posts/p', { caption: 'A hidden gem' });
    expect((await send('PUT', '/posts/p/schedule', { at })).status).toBe(422);
  });

  it('the runner publishes a post when its time comes, and clears the time', async () => {
    const { send, posts, publisher } = await ready();
    await send('PUT', '/posts/p/schedule', { at });
    const early = await publishDue(
      { posts, publisher },
      { now: new Date('2026-12-10T17:59:00Z'), pause: noPause },
    );
    expect(early).toEqual({ published: [], failed: [], waiting: [] });
    expect((await posts.get('p'))!.status).toBe('draft');
    const due = await publishDue(
      { posts, publisher },
      { now: new Date('2026-12-10T18:05:00Z'), pause: noPause },
    );
    expect(due.published).toEqual(['p']);
    const post = (await posts.get('p'))!;
    expect(post.status).toBe('published');
    expect(post.publish_at).toBeNull();
    expect(post.instagram.permalink).toBe('https://www.instagram.com/p/abc/');
  });

  it('a change of the status takes the time off: an old time never publishes a draft again', async () => {
    const { send, posts, publisher } = await ready();
    await send('PUT', '/posts/p/schedule', { at });
    for (const to of ['published', 'draft'])
      expect((await send('POST', '/posts/p/status', { to })).status).toBe(200);
    expect((await posts.get('p'))!.publish_at).toBeNull();
    const result = await publishDue(
      { posts, publisher },
      { now: new Date('2026-12-10T18:05:00Z'), pause: noPause },
    );
    expect(result).toEqual({ published: [], failed: [], waiting: [] });
    expect((await posts.get('p'))!.status).toBe('draft');
  });

  it('the runner stops when the time is taken off while Instagram works', async () => {
    const call = vi.fn(finished);
    const { send, posts, publisher } = await ready({}, call);
    await send('PUT', '/posts/p/schedule', { at });
    const result = await publishDue(
      { posts, publisher },
      {
        now: new Date('2026-12-10T18:05:00Z'),
        pause: async () => {
          await send('PUT', '/posts/p/schedule', { at: null });
        },
      },
    );
    expect(result).toEqual({ published: [], failed: [], waiting: [] });
    expect((await posts.get('p'))!.status).toBe('draft');
    expect(call.mock.calls.map(([tool]) => tool)).not.toContain(
      'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
    );
  });

  it('the runner stops when the time is taken off in the middle of a step', async () => {
    const cancel: { now?: () => Promise<unknown> } = {};
    const call = vi.fn<IgCall>(async (tool, args) => {
      if (tool === 'INSTAGRAM_GET_POST_STATUS') await cancel.now?.();
      return finished(tool, args);
    });
    const { send, posts, publisher } = await ready({}, call);
    await send('PUT', '/posts/p/schedule', { at });
    cancel.now = () => posts.schedule('p', null);
    const result = await publishDue(
      { posts, publisher },
      { now: new Date('2026-12-10T18:05:00Z'), pause: noPause },
    );
    expect(result).toEqual({ published: [], failed: [], waiting: [] });
    expect((await posts.get('p'))!.status).toBe('draft');
    expect(call.mock.calls.map(([t]) => t)).not.toContain(
      'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
    );
  });

  it('the runner keeps the reason of a failure on the post', async () => {
    const down: IgCall = () => Promise.reject(new Error('Instagram is down'));
    const { send, posts, publisher } = await ready({}, down);
    await send('PUT', '/posts/p/schedule', { at });
    const result = await publishDue(
      { posts, publisher },
      { now: new Date('2026-12-10T18:05:00Z'), pause: noPause },
    );
    expect(result.failed).toEqual(['p']);
    const post = (await posts.get('p'))!;
    expect(post.status).toBe('draft');
    expect(post.publish_error).toMatch(/Instagram is down/);
  });
});

describe('a capture with its files in the bucket', () => {
  const SITE = 'https://worldcoffeetour.com/photos';
  const store = () =>
    bucketFiles({
      SITE_URL: 'https://worldcoffeetour.com',
      BUCKET: 'wct-photos-abc123',
      AWS_ENDPOINT_URL: 'https://t3.storageapi.dev',
      AWS_ACCESS_KEY_ID: 'key-id-for-tests',
      AWS_SECRET_ACCESS_KEY: 'secret-for-tests',
    });
  /** A signed read of the bucket for this file, not the /photos redirect of the site. */
  const isSignedRead = (url: unknown, name: string) => {
    const u = new URL(String(url));
    return (
      u.host === 'wct-photos-abc123.t3.storageapi.dev' &&
      u.pathname === `/posts/p/${name}` &&
      Boolean(u.searchParams.get('X-Amz-Signature'))
    );
  };

  async function ready() {
    const calls: Record<string, unknown>[] = [];
    const call: IgCall = (tool, args) => {
      if (tool === 'INSTAGRAM_POST_IG_USER_MEDIA') calls.push(args);
      return finished(tool, args);
    };
    const s = setup({ call, store: store() });
    await s.send('PATCH', '/posts/p', {
      caption: 'On point @pacecoffeecl #worldcoffeetour',
    });
    for (const name of ['1.jpg', '2.jpg'])
      await s.send('POST', '/posts/p/photos', {
        url: `${SITE}/posts/p/${name}`,
        width: 10,
        height: 10,
        media_type: 'image/jpeg',
      });
    return { ...s, calls };
  }
  const images = (calls: Record<string, unknown>[]) =>
    calls.map((c) => c['image_url']).filter(Boolean);

  it('gives Instagram signed reads of the bucket from the publish button', async () => {
    const { send, calls } = await ready();
    let res = await send('POST', '/posts/p/publish');
    for (let i = 0; i < 10 && res.status === 202; i++)
      res = await send('POST', '/posts/p/publish');
    expect(res.status).toBe(200);
    const urls = images(calls);
    expect(urls).toHaveLength(2);
    expect(isSignedRead(urls[0], '1.jpg')).toBe(true);
    expect(isSignedRead(urls[1], '2.jpg')).toBe(true);
  });

  it('gives Instagram signed reads of the bucket from the runner of "Post later"', async () => {
    const { send, posts, publisher, calls } = await ready();
    await send('PUT', '/posts/p/schedule', { at: '2026-12-10T18:00:00Z' });
    const due = await publishDue(
      { posts, publisher, files: store() },
      { now: new Date('2026-12-10T18:05:00Z'), pause: () => Promise.resolve() },
    );
    expect(due.published).toEqual(['p']);
    const urls = images(calls);
    expect(urls).toHaveLength(2);
    expect(isSignedRead(urls[0], '1.jpg')).toBe(true);
    expect(isSignedRead(urls[1], '2.jpg')).toBe(true);
  });

  it('gives the transcription a signed read of the voice take', async () => {
    const transcribe = vi.fn(() => Promise.resolve('Good cup.'));
    const narrator = {
      transcribe,
      polish: vi.fn(),
    } as unknown as Narrator;
    const { send } = setup({ narrator, store: store() });
    const added = await send('POST', '/posts/p/narrations', {
      url: `${SITE}/posts/p/voice-1.m4a`,
      media_type: 'audio/mp4',
      duration_seconds: 3,
    });
    const { post } = (await added.json()) as {
      post: { narrations: { id: string }[] };
    };
    const res = await send(
      'POST',
      `/posts/p/narrations/${post.narrations[0]!.id}/transcribe`,
    );
    expect(res.status).toBe(200);
    const [url, type] = transcribe.mock.calls[0] as unknown as [string, string];
    expect(isSignedRead(url, 'voice-1.m4a')).toBe(true);
    expect(type).toBe('audio/mp4');
  });
});
