// The posts of the studio: the list with what each post still needs. On Neon or in memory.
import { neon } from '@neondatabase/serverless';

export const POST_STATUSES = ['draft', 'published', 'archived'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/** One row of the studio's posts table. */
export interface PostRow {
  id: string;
  slug: string;
  title: string;
  caption: string;
  status: PostStatus;
  rating: string | null;
  visited: string | null;
  /** The cafe's name, or null when the post has no cafe yet. */
  cafe: string | null;
  city: string | null;
  country: string | null;
  photos: number;
  /** The URL of the first photo. */
  cover: string | null;
  hasStory: boolean;
  /** The cafe has a pin (a place on the map): the globe shows only such stops. */
  pinned: boolean;
}

export interface PostList {
  posts: PostRow[];
  /** The count of each status, of all posts (not only of the filtered list). */
  counts: Record<'all' | PostStatus, number>;
}

export interface PostListQuery {
  status?: PostStatus;
  /** Words of the title, the caption or the city. */
  q?: string;
}

export interface PostsStore {
  list(query: PostListQuery): Promise<PostList>;
}

const plain = (s: string) =>
  s.replace(/#\w+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * What the post needs before it can be on the globe. The Instagram importer used the start of
 * the caption as the title, so such a title needs a real one. The story comes last: it is asked
 * for only when nothing else is missing.
 */
export function needsOf(post: PostRow): string[] {
  const title = plain(post.title);
  const needs = [
    ...(!title || plain(post.caption).startsWith(title) ? ['title'] : []),
    ...(post.cafe && post.pinned ? [] : ['cafe']),
    ...(post.rating ? [] : ['rating']),
  ];
  return needs.length || post.hasStory ? needs : ['story'];
}

const countsOf = (rows: { status: PostStatus }[]): PostList['counts'] => {
  const counts = { all: rows.length, draft: 0, published: 0, archived: 0 };
  for (const r of rows) counts[r.status]++;
  return counts;
};

export function memoryPosts(rows: PostRow[]): PostsStore {
  return {
    list({ status, q }) {
      const words = q?.trim().toLowerCase();
      const posts = rows
        .filter((p) => !status || p.status === status)
        .filter(
          (p) =>
            !words ||
            [p.title, p.caption, p.city ?? ''].some((t) =>
              t.toLowerCase().includes(words),
            ),
        )
        .sort((a, b) => (b.visited ?? '').localeCompare(a.visited ?? ''));
      return Promise.resolve({ posts, counts: countsOf(rows) });
    },
  };
}

type Row = Record<string, unknown>;
const text = (v: unknown) => (typeof v === 'string' ? v : null);

export function neonPosts(databaseUrl: string): PostsStore {
  const sql = neon(databaseUrl);
  return {
    async list({ status, q }) {
      // shortcut: substring match over about 130 posts; use the posts_search index (Scribe) when it grows.
      const like = q?.trim()
        ? `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`
        : null;
      const rows = await sql`
        select p.id, p.slug, p.title, p.caption, p.status, p.rating,
          to_char(p.visited_on, 'YYYY-MM-DD') as visited, p.story is not null as has_story,
          (c.lat is not null and c.lng is not null) as pinned,
          c.name as cafe, c.city, c.country,
          (select count(*) from photos ph where ph.post_id = p.id)::int as photos,
          (select coalesce(ph.blob_url, ph.source_url) from photos ph
            where ph.post_id = p.id order by ph.position limit 1) as cover
        from posts p left join cafes c on c.id = p.cafe_id
        where (${status ?? null}::text is null or p.status = ${status ?? null})
          and (${like}::text is null or p.title ilike ${like} or p.caption ilike ${like}
            or c.city ilike ${like})
        order by p.visited_on desc`;
      const counted =
        await sql`select status, count(*)::int as n from posts group by status`;
      const counts = { all: 0, draft: 0, published: 0, archived: 0 };
      for (const r of counted) {
        counts[r['status'] as PostStatus] = Number(r['n']);
        counts.all += Number(r['n']);
      }
      const posts = rows.map((r: Row): PostRow => ({
        id: String(r['id']),
        slug: String(r['slug']),
        title: String(r['title']),
        caption: String(r['caption']),
        status: r['status'] as PostStatus,
        rating: text(r['rating']),
        visited: text(r['visited']),
        cafe: text(r['cafe']),
        city: text(r['city']),
        country: text(r['country']),
        photos: Number(r['photos']),
        cover: text(r['cover']),
        hasStory: r['has_story'] === true,
        pinned: r['pinned'] === true,
      }));
      return { posts, counts };
    },
  };
}
