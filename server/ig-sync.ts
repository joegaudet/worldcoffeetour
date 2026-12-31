// The Instagram sync: each new #worldcoffeetour post on Instagram becomes a draft in the studio,
// with its photos copied into Blob (the Instagram media URLs expire). The cron and the "Check
// Instagram" button of the studio run it. The ig_media table is the ledger: it keeps the id of
// each imported media, so a second run makes no second draft.
import { connect } from './sql';
import { SlugTaken, type PostsStore } from './posts-store';

/** One media item of the Instagram Graph API. */
export interface IgMedia {
  id: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  /** "2026-12-01T10:00:00+0000" */
  timestamp: string;
  children?: {
    data: {
      id?: string;
      media_type?: string;
      media_url?: string;
      thumbnail_url?: string;
    }[];
  };
}

/** One page of media, newest first. `after` is the cursor of the next page. */
export type IgSource = (
  since: number,
  after?: string,
) => Promise<{ media: IgMedia[]; after?: string }>;

/** The ig_media table. */
export interface IgLedger {
  /** The date (YYYY-MM-DD) of the newest imported media, or null. */
  newest(): Promise<string | null>;
  known(ids: string[]): Promise<Set<string>>;
  record(media: IgMedia, postId: string): Promise<void>;
  /** The media of a post that is on Instagram, or null: an imported post is there already. */
  posted(
    postId: string,
  ): Promise<{ media: string; permalink: string | null } | null>;
}

/** Copies a photo to Blob at this pathname, and gives its URL. */
export type CopyPhoto = (source: string, pathname: string) => Promise<string>;

export interface SyncResult {
  /** The media that the sync read. */
  checked: number;
  added: { id: string; slug: string; title: string }[];
  /** The photos that did not copy. Their drafts are there. */
  failed: string[];
  /** More new posts wait for the next run. */
  more: boolean;
}

/** The answer when the server has no Composio settings (server/vercel.ts). */
export const NO_INSTAGRAM =
  'Instagram is not set up: give the server COMPOSIO_API_KEY, COMPOSIO_USER_ID and COMPOSIO_INSTAGRAM_ACCOUNT.';

const TAG = 'worldcoffeetour';

/** The edit distance of two words (Levenshtein). */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length]!;
}

/** The caption has #worldcoffeetour, or a typo of it (two letters at most). */
export function hasTourTag(caption: string): boolean {
  return (caption.toLowerCase().match(/#\w+/g) ?? []).some(
    (tag) => distance(tag.slice(1), TAG) <= 2,
  );
}
const DAY = 24 * 60 * 60;
/** The pages of one run at most (50 media each). */
const MAX_PAGES = 10;

const dateOf = (m: IgMedia) => m.timestamp.slice(0, 10);

/** The first line of the caption, with no hashtags, 80 characters at most. */
export function titleOf(caption: string): string {
  const line = (caption.split('\n')[0] ?? '')
    .replace(/#\w+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}

const slugWords = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, 5)
    .join('-');

/** The photo of each item of a carousel, or of the post: a video gives its thumbnail. */
function photoUrls(m: IgMedia): string[] {
  const items = m.children?.data.length ? m.children.data : [m];
  return items
    .map((c) => (c.media_type === 'VIDEO' ? c.thumbnail_url : c.media_url))
    .filter((u): u is string => Boolean(u));
}

/** The media since this time (Unix seconds), newest first, page after page. */
async function readMedia(source: IgSource, since: number): Promise<IgMedia[]> {
  const read: IgMedia[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await source(since, after);
    read.push(...answer.media);
    after = answer.after;
    if (!after) break;
  }
  return read;
}

/** Makes the draft of one media item, records it, and copies its photos. */
async function importMedia(
  m: IgMedia,
  { ledger, posts, copy }: Pick<SyncOptions, 'ledger' | 'posts' | 'copy'>,
  result: SyncResult,
) {
  const caption = (m.caption ?? '').slice(0, 2200);
  const title = titleOf(caption) || 'Instagram post';
  const base = `${dateOf(m)}-${slugWords(title) || `ig-${m.id}`}`;
  const post = await createWithFreeSlug(posts, base, {
    title,
    visited_on: dateOf(m),
    caption,
  });
  // At once: if a later step fails, the next run does not make this draft again.
  await ledger.record(m, post.id);
  result.added.push({ id: post.id, slug: post.slug, title });
  for (const [i, url] of photoUrls(m).entries()) {
    try {
      const blobUrl = await copy(url, `posts/${post.id}/ig-${i + 1}.jpg`);
      await posts.addPhoto(post.id, {
        url: blobUrl,
        width: null,
        height: null,
        caption: null,
      });
    } catch (error) {
      result.failed.push(
        `Photo ${i + 1} of ${post.slug}: ${(error as Error).message}`,
      );
    }
  }
}

export interface SyncOptions {
  source: IgSource;
  ledger: IgLedger;
  posts: PostsStore;
  copy: CopyPhoto;
  /** The drafts of one run at most: each copies its photos, and a function has 300 s. */
  maxNew?: number;
}

export async function syncInstagram(options: SyncOptions): Promise<SyncResult> {
  const { source, ledger, maxNew = 5 } = options;
  const newest = await ledger.newest();
  // A day of margin for time zones: the ledger skips the media that it knows.
  const since = newest ? Date.parse(`${newest}T00:00:00Z`) / 1000 - DAY : 0;
  const read = await readMedia(source, since);
  const tagged = read.filter((m) => hasTourTag(m.caption ?? ''));
  const known = await ledger.known(tagged.map((m) => m.id));
  const fresh = tagged
    .filter((m) => !known.has(m.id))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const result: SyncResult = {
    checked: read.length,
    added: [],
    failed: [],
    more: fresh.length > maxNew,
  };
  for (const m of fresh.slice(0, maxNew)) await importMedia(m, options, result);
  return result;
}

async function createWithFreeSlug(
  posts: PostsStore,
  base: string,
  fields: { title: string; visited_on: string; caption: string },
) {
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    try {
      return await posts.create({ ...fields, slug }, undefined, {
        createdBy: null,
        source: 'sync',
      });
    } catch (error) {
      if (!(error instanceof SlugTaken) || n >= 20) throw error;
    }
  }
}

/** The ledger in memory, for the tests. */
export function memoryLedger(rows: { id: string; taken: string }[]): IgLedger {
  const all: {
    id: string;
    taken: string;
    postId?: string;
    permalink?: string | undefined;
  }[] = [...rows];
  return {
    newest: () =>
      Promise.resolve(
        all
          .map((r) => r.taken)
          .sort()
          .at(-1) ?? null,
      ),
    known: (ids) =>
      Promise.resolve(
        new Set(ids.filter((id) => all.some((r) => r.id === id))),
      ),
    record: (m, postId) => {
      all.push({
        id: m.id,
        taken: dateOf(m),
        postId,
        permalink: m.permalink,
      });
      return Promise.resolve();
    },
    posted: (postId) => {
      const row = all.find((r) => r.postId === postId);
      return Promise.resolve(
        row ? { media: row.id, permalink: row.permalink ?? null } : null,
      );
    },
  };
}

export function neonLedger(databaseUrl: string): IgLedger {
  const sql = connect(databaseUrl);
  return {
    async newest() {
      const rows =
        await sql`select to_char(max(taken_at), 'YYYY-MM-DD') as newest from ig_media`;
      return (rows[0]?.['newest'] as string | null) ?? null;
    },
    async known(ids) {
      if (!ids.length) return new Set();
      const rows =
        await sql`select ig_media_id from ig_media where ig_media_id = any(${ids})`;
      return new Set(rows.map((r) => String(r['ig_media_id'])));
    },
    async record(m, postId) {
      await sql`insert into ig_media (ig_media_id, permalink, caption, taken_at, post_id)
        values (${m.id}, ${m.permalink ?? null}, ${m.caption ?? null}, ${dateOf(m)}, ${postId})
        on conflict (ig_media_id) do nothing`;
    },
    async posted(postId) {
      const [row] = await sql`select ig_media_id, permalink from ig_media
        where post_id = ${postId} order by taken_at desc limit 1`;
      return row
        ? {
            media: String(row['ig_media_id']),
            permalink: (row['permalink'] as string | null) ?? null,
          }
        : null;
    },
  };
}

/** Instagram through Composio: the connected account of the user holds the Instagram login. */
export function composioSource({
  apiKey,
  userId,
  accountId,
  igUserId,
  http = globalThis.fetch,
}: {
  apiKey: string;
  userId: string;
  accountId: string;
  igUserId: string;
  /** The HTTP client. The tests give a stub. */
  http?: (url: string, init?: RequestInit) => Promise<Response>;
}): IgSource {
  return async (since, after) => {
    const res = await http(
      'https://backend.composio.dev/api/v3.1/tools/execute/INSTAGRAM_GET_IG_USER_MEDIA',
      {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          connected_account_id: accountId,
          arguments: {
            ig_user_id: igUserId,
            limit: 50,
            ...(since ? { since } : {}),
            ...(after ? { after } : {}),
            fields:
              'id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,children{media_url,media_type,thumbnail_url}',
          },
        }),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      successful?: boolean;
      error?: string | { message?: string } | null;
      data?: {
        data?: IgMedia[];
        paging?: { next?: string; cursors?: { after?: string } };
      };
    } | null;
    if (!res.ok || !body?.successful) {
      const error = body?.error;
      throw new Error(
        `Composio answered ${res.status}: ${
          typeof error === 'string' ? error : (error?.message ?? 'no message')
        }`,
      );
    }
    const paging = body.data?.paging;
    // The last page also has cursors: only `next` says that a page follows.
    const next = paging?.next ? paging.cursors?.after : undefined;
    return { media: body.data?.data ?? [], ...(next ? { after: next } : {}) };
  };
}
