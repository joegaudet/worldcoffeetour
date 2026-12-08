// The posts of the studio: the list, one post, and the writes. On Neon or in memory. The rules
// of the workflow (which status change is allowed, the slug lock) are in studio-api.ts.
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
  /**
   * The cafe has a full place: a pin, a city, a country and a continent. The globe and its
   * links need all of them (server/data.ts).
   */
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

/** The fields of a post that the studio edits (app/schema/post.json). */
export interface PostFields {
  title: string;
  slug: string;
  visited_on: string;
  rating?: string;
  caption?: string;
  /** Markdown. */
  story?: string;
  tasting?: Record<string, string>;
}

/** A cafe as the review skill sends it (app/schema/cafe.json). */
export interface CafeInput {
  name: string;
  instagram?: string;
  website?: string;
  address?: string;
  neighbourhood?: string;
  city?: string;
  country?: string;
  continent?: string;
  lat?: number;
  lng?: number;
}

/** One post, as the studio editor shows it. */
export interface PostDetail {
  id: string;
  slug: string;
  status: PostStatus;
  title: string;
  caption: string;
  story: string | null;
  rating: string | null;
  visited_on: string;
  tasting: Record<string, string> | null;
  /** The date of the first publish (ISO 8601), or null. */
  published_at: string | null;
  cafe: {
    name: string;
    city: string | null;
    country: string | null;
    pinned: boolean;
  } | null;
  photos: { url: string; caption: string | null }[];
}

/** A write gave a slug that another post has. */
export class SlugTaken extends Error {
  constructor(slug: string) {
    super(`Another post has the slug "${slug}".`);
  }
}

export interface PostsStore {
  list(query: PostListQuery): Promise<PostList>;
  /** Null when no post has this id. */
  get(id: string): Promise<PostDetail | null>;
  /** Makes a draft. With a cafe, adds the cafe or updates the cafe of the same name and city. */
  create(fields: PostFields, cafe?: CafeInput): Promise<PostDetail>;
  /** Changes the given fields. Null when no post has this id. */
  update(id: string, fields: Partial<PostFields>): Promise<PostDetail | null>;
  /** Sets the status. The first publish records `published_at`. */
  setStatus(id: string, status: PostStatus): Promise<PostDetail | null>;
}

const plain = (s: string) =>
  s.replace(/#\w+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * What the post needs before it can be on the globe. The Instagram importer used the start of
 * the caption as the title, so such a title needs a real one. The story comes last: it is asked
 * for only when nothing else is missing.
 */
export function needsOf(
  post: Pick<
    PostRow,
    'title' | 'caption' | 'cafe' | 'pinned' | 'rating' | 'hasStory'
  >,
): string[] {
  const title = plain(post.title);
  const needs = [
    ...(!title || plain(post.caption).startsWith(title) ? ['title'] : []),
    ...(post.cafe && post.pinned ? [] : ['cafe']),
    ...(post.rating ? [] : ['rating']),
  ];
  return needs.length || post.hasStory ? needs : ['story'];
}

/** The facts of a post detail that `needsOf` reads. */
export const needsOfDetail = (post: PostDetail) =>
  needsOf({
    title: post.title,
    caption: post.caption,
    cafe: post.cafe?.name ?? null,
    pinned: post.cafe?.pinned ?? false,
    rating: post.rating,
    hasStory: Boolean(post.story),
  });

const countsOf = (rows: { status: PostStatus }[]): PostList['counts'] => {
  const counts = { all: rows.length, draft: 0, published: 0, archived: 0 };
  for (const r of rows) counts[r.status]++;
  return counts;
};

const NOW = () => new Date().toISOString();

const fromRow = (r: PostRow): PostDetail => ({
  id: r.id,
  slug: r.slug,
  status: r.status,
  title: r.title,
  caption: r.caption,
  story: r.hasStory ? 'A story.' : null,
  rating: r.rating,
  visited_on: r.visited ?? '',
  tasting: null,
  published_at: r.status === 'draft' ? null : '2025-01-01T00:00:00.000Z',
  cafe: r.cafe
    ? { name: r.cafe, city: r.city, country: r.country, pinned: r.pinned }
    : null,
  photos: Array.from({ length: r.photos }, (_, i) => ({
    url:
      i === 0 && r.cover
        ? r.cover
        : `https://blob.example/${r.id}-${i + 1}.jpg`,
    caption: null,
  })),
});

const toRow = (p: PostDetail): PostRow => ({
  id: p.id,
  slug: p.slug,
  title: p.title,
  caption: p.caption,
  status: p.status,
  rating: p.rating,
  visited: p.visited_on,
  cafe: p.cafe?.name ?? null,
  city: p.cafe?.city ?? null,
  country: p.cafe?.country ?? null,
  photos: p.photos.length,
  cover: p.photos[0]?.url ?? null,
  hasStory: Boolean(p.story),
  pinned: p.cafe?.pinned ?? false,
});

/** Writes the given fields into a post. An empty story is no story. */
const applyFields = (
  post: PostDetail,
  fields: Partial<PostFields>,
): PostDetail => ({
  ...post,
  ...(fields.title === undefined ? {} : { title: fields.title }),
  ...(fields.slug === undefined ? {} : { slug: fields.slug }),
  ...(fields.visited_on === undefined ? {} : { visited_on: fields.visited_on }),
  ...(fields.rating === undefined ? {} : { rating: fields.rating }),
  ...(fields.caption === undefined ? {} : { caption: fields.caption }),
  ...(fields.story === undefined ? {} : { story: fields.story || null }),
  ...(fields.tasting === undefined ? {} : { tasting: fields.tasting }),
});

export function memoryPosts(rows: PostRow[]): PostsStore {
  const posts = rows.map(fromRow);
  let next = 0;
  const find = (id: string) => posts.find((p) => p.id === id);
  const checkSlug = (slug: string | undefined, id: string) => {
    if (slug && posts.some((p) => p.slug === slug && p.id !== id))
      throw new SlugTaken(slug);
  };
  const copy = (p: PostDetail | undefined) =>
    Promise.resolve(p ? structuredClone(p) : null);
  return {
    list({ status, q }) {
      const words = q?.trim().toLowerCase();
      const list = posts
        .map(toRow)
        .filter((p) => !status || p.status === status)
        .filter(
          (p) =>
            !words ||
            [p.title, p.caption, p.city ?? ''].some((t) =>
              t.toLowerCase().includes(words),
            ),
        )
        .sort((a, b) => (b.visited ?? '').localeCompare(a.visited ?? ''));
      return Promise.resolve({ posts: list, counts: countsOf(posts) });
    },
    get: (id) => copy(find(id)),
    create(fields, cafe) {
      checkSlug(fields.slug, '');
      const post = applyFields(
        {
          id: `new-${++next}`,
          slug: '',
          status: 'draft',
          title: '',
          caption: '',
          story: null,
          rating: null,
          visited_on: '',
          tasting: null,
          published_at: null,
          photos: [],
          cafe: cafe
            ? {
                name: cafe.name,
                city: cafe.city ?? null,
                country: cafe.country ?? null,
                pinned:
                  cafe.lat !== undefined &&
                  cafe.lng !== undefined &&
                  Boolean(cafe.city && cafe.country && cafe.continent),
              }
            : null,
        },
        fields,
      );
      posts.push(post);
      return copy(post) as Promise<PostDetail>;
    },
    update(id, fields) {
      const i = posts.findIndex((p) => p.id === id);
      if (i < 0) return copy(undefined);
      checkSlug(fields.slug, id);
      posts[i] = applyFields(posts[i]!, fields);
      return copy(posts[i]);
    },
    setStatus(id, status) {
      const post = find(id);
      if (!post) return copy(undefined);
      post.status = status;
      if (status === 'published') post.published_at ??= NOW();
      return copy(post);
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
          (c.lat is not null and c.lng is not null and c.city is not null and c.country is not null
            and c.continent is not null) as pinned,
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
    get,
    async create(fields, cafe) {
      const post = [
        fields.slug,
        fields.title,
        fields.visited_on,
        fields.rating ?? null,
        fields.caption ?? '',
        fields.story || null,
        fields.tasting ? JSON.stringify(fields.tasting) : null,
      ];
      const insertPost = (cafeId: string) => `
        insert into posts (slug, title, visited_on, rating, caption, story, tasting, cafe_id)
        values ($1, $2, $3::date, $4, $5, to_jsonb($6::text), $7::jsonb, ${cafeId})
        returning id`;
      const rows = await slugSafe(fields.slug, () =>
        cafe
          ? sql.query(
              `with c as (
                insert into cafes (name, instagram, website, address, neighbourhood, city,
                  country, continent, lat, lng)
                values ($8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
                on conflict (name, city) do update set
                  instagram = coalesce(excluded.instagram, cafes.instagram),
                  website = coalesce(excluded.website, cafes.website),
                  address = coalesce(excluded.address, cafes.address),
                  neighbourhood = coalesce(excluded.neighbourhood, cafes.neighbourhood),
                  country = coalesce(excluded.country, cafes.country),
                  continent = coalesce(excluded.continent, cafes.continent),
                  lat = coalesce(excluded.lat, cafes.lat),
                  lng = coalesce(excluded.lng, cafes.lng)
                returning id)
              ${insertPost('(select id from c)')}`,
              [
                ...post,
                cafe.name,
                cafe.instagram ?? null,
                cafe.website ?? null,
                cafe.address ?? null,
                cafe.neighbourhood ?? null,
                cafe.city ?? null,
                cafe.country ?? null,
                cafe.continent ?? null,
                cafe.lat ?? null,
                cafe.lng ?? null,
              ],
            )
          : sql.query(insertPost('null'), post),
      );
      return (await get(String(rows[0]!['id'])))!;
    },
    async update(id, fields) {
      if (!UUID.test(id)) return null;
      const params: unknown[] = [id];
      /** `column = $n`, or the cast with `?` in place of `$n`. */
      const set = (column: string, value: unknown, cast = '?') => {
        params.push(value);
        return `${column} = ${cast.replace('?', `$${params.length}`)}`;
      };
      const sets = [
        fields.title === undefined ? '' : set('title', fields.title),
        fields.slug === undefined ? '' : set('slug', fields.slug),
        fields.visited_on === undefined
          ? ''
          : set('visited_on', fields.visited_on, '?::date'),
        fields.rating === undefined ? '' : set('rating', fields.rating),
        fields.caption === undefined ? '' : set('caption', fields.caption),
        fields.story === undefined
          ? ''
          : set('story', fields.story || null, 'to_jsonb(?::text)'),
        fields.tasting === undefined
          ? ''
          : set('tasting', JSON.stringify(fields.tasting), '?::jsonb'),
        'updated_at = now()',
      ].filter(Boolean);
      const rows = await slugSafe(fields.slug, () =>
        sql.query(
          `update posts set ${sets.join(', ')} where id = $1 returning id`,
          params,
        ),
      );
      return rows.length ? get(id) : null;
    },
    async setStatus(id, status) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set status = $2, updated_at = now(),
          published_at = case when $2 = 'published' then coalesce(published_at, now())
            else published_at end
        where id = $1 returning id`,
        [id, status],
      );
      return rows.length ? get(id) : null;
    },
  };

  async function get(id: string): Promise<PostDetail | null> {
    if (!UUID.test(id)) return null;
    const rows = await sql.query(
      `select p.id, p.slug, p.status, p.title, p.caption, p.story #>> '{}' as story, p.rating,
        to_char(p.visited_on, 'YYYY-MM-DD') as visited_on, p.tasting,
        to_char(p.published_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as published_at,
        c.name as cafe_name, c.city, c.country, (c.lat is not null and c.lng is not null and c.city is not null and c.country is not null
            and c.continent is not null) as pinned,
        coalesce((select json_agg(json_build_object(
            'url', coalesce(ph.blob_url, ph.source_url), 'caption', ph.caption) order by ph.position)
          from photos ph where ph.post_id = p.id), '[]') as photos
      from posts p left join cafes c on c.id = p.cafe_id
      where p.id = $1`,
      [id],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      id: String(r['id']),
      slug: String(r['slug']),
      status: r['status'] as PostStatus,
      title: String(r['title']),
      caption: String(r['caption']),
      story: text(r['story']),
      rating: text(r['rating']),
      visited_on: String(r['visited_on']),
      tasting: (r['tasting'] as Record<string, string> | null) ?? null,
      published_at: text(r['published_at']),
      cafe: r['cafe_name']
        ? {
            name: String(r['cafe_name']),
            city: text(r['city']),
            country: text(r['country']),
            pinned: r['pinned'] === true,
          }
        : null,
      photos: r['photos'] as PostDetail['photos'],
    };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Runs a write, and turns the unique error of `posts.slug` into `SlugTaken`. */
async function slugSafe<T>(
  slug: string | undefined,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const e = error as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === 'posts_slug_key')
      throw new SlugTaken(slug ?? '');
    throw error;
  }
}
