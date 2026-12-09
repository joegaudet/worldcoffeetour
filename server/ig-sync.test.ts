import { describe, expect, it, vi } from 'vitest';
import { memoryPosts } from './posts-store';
import {
  composioSource,
  hasTourTag,
  memoryLedger,
  syncInstagram,
  type IgMedia,
  type IgSource,
} from './ig-sync';

const media = (over: Partial<IgMedia> & { id: string }): IgMedia => ({
  caption: 'A cortado at Cafe Ojo. #worldcoffeetour',
  media_type: 'IMAGE',
  media_url: `https://cdn.ig.example/${over.id}.jpg`,
  permalink: `https://www.instagram.com/p/${over.id}/`,
  timestamp: '2026-12-01T10:00:00+0000',
  ...over,
});

/** A source of pages of media, newest first, as the Graph API gives them. */
function pages(...list: IgMedia[][]) {
  const calls: { since: number; after?: string }[] = [];
  const source: IgSource = (since, after) => {
    calls.push({ since, ...(after ? { after } : {}) });
    const i = after ? Number(after) : 0;
    return Promise.resolve({
      media: list[i] ?? [],
      ...(i + 1 < list.length ? { after: String(i + 1) } : {}),
    });
  };
  return { source, calls };
}

function setup(known: { id: string; taken: string }[] = []) {
  const posts = memoryPosts([]);
  const ledger = memoryLedger(known);
  const copy = vi.fn((src: string, pathname: string) =>
    Promise.resolve(
      `https://store.public.blob.vercel-storage.com/${pathname}?from=${src.split('/').pop()}`,
    ),
  );
  return { posts, ledger, copy };
}

describe('syncInstagram', () => {
  it('makes a draft of each new #worldcoffeetour post, oldest first, with its photos in Blob', async () => {
    const { posts, ledger, copy } = setup();
    const { source } = pages([
      media({
        id: 'b',
        timestamp: '2026-12-03T09:00:00+0000',
        caption: 'Second stop: Pilot Coffee.\nGreat beans #WorldCoffeeTour',
        media_type: 'CAROUSEL_ALBUM',
        children: {
          data: [
            {
              id: 'b1',
              media_type: 'IMAGE',
              media_url: 'https://cdn.ig.example/b1.jpg',
            },
            {
              id: 'b2',
              media_type: 'VIDEO',
              media_url: 'https://cdn.ig.example/b2.mp4',
              thumbnail_url: 'https://cdn.ig.example/b2-thumb.jpg',
            },
          ],
        },
      }),
      media({ id: 'a', timestamp: '2026-12-01T10:00:00+0000' }),
    ]);
    const result = await syncInstagram({ source, ledger, posts, copy });

    expect(result.added.map((a) => a.slug)).toEqual([
      '2026-12-01-a-cortado-at-cafe-ojo',
      '2026-12-03-second-stop-pilot-coffee',
    ]);
    expect(result).toMatchObject({ checked: 2, failed: [], more: false });
    const second = (await posts.get(result.added[1]!.id))!;
    expect(second).toMatchObject({
      status: 'draft',
      source: 'sync',
      created_by: null,
      title: 'Second stop: Pilot Coffee.',
      visited_on: '2026-12-03',
      caption: 'Second stop: Pilot Coffee.\nGreat beans #WorldCoffeeTour',
    });
    expect(second.photos.map((p) => p.url)).toEqual([
      `https://store.public.blob.vercel-storage.com/posts/${second.id}/ig-1.jpg?from=b1.jpg`,
      `https://store.public.blob.vercel-storage.com/posts/${second.id}/ig-2.jpg?from=b2-thumb.jpg`,
    ]);
    expect(await ledger.known(['a', 'b'])).toEqual(new Set(['a', 'b']));
  });

  it('skips media with no #worldcoffeetour and media that it knows: a second run adds nothing', async () => {
    const { posts, ledger, copy } = setup([{ id: 'old', taken: '2026-09-06' }]);
    const { source } = pages([
      media({ id: 'dog', caption: 'A walk with the dog' }),
      media({ id: 'new' }),
      media({ id: 'old', timestamp: '2026-09-06T17:08:41+0000' }),
    ]);
    const first = await syncInstagram({ source, ledger, posts, copy });
    expect(first.added).toHaveLength(1);
    expect(first.checked).toBe(3);
    const again = await syncInstagram({ source, ledger, posts, copy });
    expect(again.added).toEqual([]);
    expect((await posts.list({})).posts).toHaveLength(1);
  });

  it('asks for the media from the day before the newest known post, and follows the pages', async () => {
    const { posts, ledger, copy } = setup([
      { id: 'x', taken: '2026-09-06' },
      { id: 'y', taken: '2025-01-01' },
    ]);
    const { source, calls } = pages(
      [media({ id: 'p1' })],
      [media({ id: 'p2' })],
    );
    const result = await syncInstagram({ source, ledger, posts, copy });
    const since = Date.parse('2026-09-05T00:00:00Z') / 1000;
    expect(calls).toEqual([{ since }, { since, after: '1' }]);
    expect(result.added).toHaveLength(2);
  });

  it('makes at most maxNew drafts in one run, and says that more wait', async () => {
    const { posts, ledger, copy } = setup();
    const { source } = pages([
      media({
        id: 'c',
        timestamp: '2026-12-03T00:00:00+0000',
        caption: 'C #worldcoffeetour',
      }),
      media({
        id: 'b',
        timestamp: '2026-12-02T00:00:00+0000',
        caption: 'B #worldcoffeetour',
      }),
      media({
        id: 'a',
        timestamp: '2026-12-01T00:00:00+0000',
        caption: 'A #worldcoffeetour',
      }),
    ]);
    const first = await syncInstagram({
      source,
      ledger,
      posts,
      copy,
      maxNew: 2,
    });
    expect(first.added.map((a) => a.title)).toEqual(['A', 'B']);
    expect(first.more).toBe(true);
    const next = await syncInstagram({
      source,
      ledger,
      posts,
      copy,
      maxNew: 2,
    });
    expect(next.added.map((a) => a.title)).toEqual(['C']);
    expect(next.more).toBe(false);
  });

  it('gives a taken slug a number', async () => {
    const { posts, ledger, copy } = setup();
    const { source } = pages([
      media({ id: 'b', caption: 'Same words #worldcoffeetour' }),
      media({ id: 'a', caption: 'Same words #worldcoffeetour' }),
    ]);
    const result = await syncInstagram({ source, ledger, posts, copy });
    expect(result.added.map((a) => a.slug)).toEqual([
      '2026-12-01-same-words',
      '2026-12-01-same-words-2',
    ]);
  });

  it('keeps the draft when a photo copy fails, and reports the failure', async () => {
    const { posts, ledger } = setup();
    const copy = vi.fn(() => Promise.reject(new Error('HTTP 403')));
    const { source } = pages([media({ id: 'a' })]);
    const result = await syncInstagram({ source, ledger, posts, copy });
    expect(result.added).toHaveLength(1);
    expect(result.failed).toEqual([
      'Photo 1 of 2026-12-01-a-cortado-at-cafe-ojo: HTTP 403',
    ]);
    expect((await posts.get(result.added[0]!.id))!.photos).toEqual([]);
  });
});

describe('composioSource', () => {
  const options = {
    apiKey: 'key',
    userId: 'joe',
    accountId: 'ca_1',
    igUserId: 'me',
  };
  const answer = (status: number, body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  it('asks Composio for one page since a time, and gives the next cursor only when a page follows', async () => {
    const http = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      () =>
        answer(200, {
          successful: true,
          error: null,
          data: {
            data: [{ id: 'a', timestamp: '2026-12-01T00:00:00+0000' }],
            paging: { cursors: { after: 'CUR' }, next: 'https://graph/next' },
          },
        }),
    );
    const page = await composioSource({ ...options, http })(1788480000, 'PREV');
    expect(page).toEqual({
      media: [{ id: 'a', timestamp: '2026-12-01T00:00:00+0000' }],
      after: 'CUR',
    });
    const [url, init] = http.mock.calls[0]!;
    expect(url).toBe(
      'https://backend.composio.dev/api/v3.1/tools/execute/INSTAGRAM_GET_IG_USER_MEDIA',
    );
    expect(new Headers(init?.headers).get('x-api-key')).toBe('key');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      user_id: 'joe',
      connected_account_id: 'ca_1',
      arguments: {
        ig_user_id: 'me',
        since: 1788480000,
        after: 'PREV',
        limit: 50,
      },
    });

    const last = vi.fn(() =>
      answer(200, {
        successful: true,
        data: { data: [], paging: { cursors: { after: 'END' } } },
      }),
    );
    expect(await composioSource({ ...options, http: last })(0)).toEqual({
      media: [],
    });
  });

  it('throws the error of Composio', async () => {
    const http = vi.fn(() =>
      answer(401, { error: { message: 'Invalid API key' } }),
    );
    await expect(composioSource({ ...options, http })(0)).rejects.toThrow(
      'Composio answered 401: Invalid API key',
    );
  });
});

describe('hasTourTag', () => {
  it('accepts the tag in any case, and a typo of two letters at most', () => {
    expect(hasTourTag('Cortado #WorldCoffeeTour')).toBe(true);
    expect(hasTourTag('#wordcofeetour great beans')).toBe(true);
    expect(hasTourTag('#worldcpffeetour')).toBe(true);
    expect(hasTourTag('Pints #worldbeertour')).toBe(false);
    expect(hasTourTag('#coffeearoundtheworld')).toBe(false);
    expect(hasTourTag('worldcoffeetour, with no hash')).toBe(false);
  });
});
