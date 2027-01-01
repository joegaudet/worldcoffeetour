// The posts of the studio: the list, one post, and the writes. On Neon or in memory. The rules
// of the workflow (which status change is allowed, the slug lock) are in studio-api.ts.
import { connect } from './sql';
import type { IgState } from './ig-publish';
import type { Interview, Like } from '../studio/interview-types';

export const POST_STATUSES = ['draft', 'published', 'archived'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/** Where a post came from: a studio user, the Instagram sync, or the review skill (the token). */
export type PostSource = 'studio' | 'sync' | 'skill';

/** Who made a new post, and how. */
export interface PostOrigin {
  createdBy: string | null;
  source: PostSource;
}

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
  /** Only for the posts in memory of the tests. Default `studio`. */
  source?: PostSource;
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

/** A cafe as the studio cafe form shows it. */
export interface CafeDetail extends CafeInput {
  id: string;
  /** On the globe: a pin, a city, a country and a continent. */
  pinned: boolean;
}

/** A cafe in the cafe search of the post editor. */
export interface CafeSummary {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  pinned: boolean;
}

/** A cafe has a full place: the globe and its links need each of these. */
export const placed = (c: CafeInput) =>
  c.lat != null && c.lng != null && Boolean(c.city && c.country && c.continent);

/** The same test in SQL, on the cafes table as `c`. */
const PLACED = `(c.lat is not null and c.lng is not null and c.city is not null
  and c.country is not null and c.continent is not null)`;

const CAFE_FIELDS = [
  'name',
  'instagram',
  'website',
  'address',
  'neighbourhood',
  'city',
  'country',
  'continent',
  'lat',
  'lng',
] as const;

/** A write gave the name and city of another cafe. */
export class CafeTaken extends Error {
  constructor(c: CafeInput) {
    super(`Another cafe is called "${c.name}" in ${c.city ?? 'no city'}.`);
  }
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
  cafe: CafeSummary | null;
  photos: PhotoDetail[];
  /** The voice takes of a capture, in order. */
  narrations: NarrationDetail[];
  /** The Instagram publish of the studio (server/ig-publish.ts). */
  instagram: IgState;
  /** The studio user who made the post. Null for the review skill and the sync. */
  created_by: string | null;
  source: PostSource;
  /** "Post later": the runner publishes the draft after this time (ISO 8601), or null. */
  publish_at: string | null;
  /** Why the last publish of the runner failed, or null. */
  publish_error: string | null;
  /** The Ask phase: the likes that Joe confirmed and the count of the questions. None before it. */
  interview?: Interview;
}

export const NARRATION_STATUSES = [
  'uploaded',
  'transcribed',
  'failed',
] as const;
export type NarrationStatus = (typeof NARRATION_STATUSES)[number];

/** One voice take: an audio file in Blob and its transcript. */
export interface NarrationDetail {
  id: string;
  url: string;
  media_type: string;
  duration_seconds: number | null;
  transcript: string | null;
  status: NarrationStatus;
}

/** A voice take that the browser uploaded to Blob. */
export interface NewNarration {
  url: string;
  media_type: string;
  duration_seconds: number | null;
}

export const NO_INSTAGRAM_YET: IgState = {
  children: [],
  container: null,
  media: null,
  permalink: null,
};

/** One photo of a post, in order. */
export interface PhotoDetail {
  id: string;
  url: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  /** `image/jpeg`, `video/mp4`, …; null for a photo from before the capture. */
  media_type: string | null;
  /** The still of a clip. */
  poster_url: string | null;
}

/** A photo or a clip that the browser uploaded to Blob. */
export interface NewPhoto {
  url: string;
  width: number | null;
  height: number | null;
  caption: string | null;
  media_type?: string | null;
  poster_url?: string | null;
}

/** A write gave a slug that another post has. */
export class SlugTaken extends Error {
  constructor(slug: string) {
    super(`Another post has the slug "${slug}".`);
  }
}

/** One day of a post in the calendar of the studio: its visit, or the day it goes out. */
export interface CalendarEntry {
  id: string;
  title: string;
  status: PostStatus;
  cover: string | null;
  /** YYYY-MM-DD: the visit, or the day of "Post later" (UTC) for a scheduled draft. */
  date: string;
  kind: 'visit' | 'scheduled';
}

/** A published review, as the polish reads it for Joe's voice. */
export interface Review {
  title: string;
  caption: string;
  story: string | null;
}

export interface PostsStore {
  list(query: PostListQuery): Promise<PostList>;
  /** Null when no post has this id. */
  get(id: string): Promise<PostDetail | null>;
  /**
   * Makes a draft, by a studio user or by no user. With a cafe, adds the cafe or updates the
   * cafe of the same name and city.
   */
  create(
    fields: PostFields,
    cafe: CafeInput | undefined,
    origin: PostOrigin,
  ): Promise<PostDetail>;
  /** Gives all the posts of a user to another user (before the first user is removed). */
  reassign(fromUserId: string, toUserId: string): Promise<void>;
  /** Changes the given fields. Null when no post has this id. */
  update(id: string, fields: Partial<PostFields>): Promise<PostDetail | null>;
  /**
   * Sets the status. The first publish records `published_at`. A change takes the "Post later"
   * time off, so an old time never publishes a draft again.
   */
  setStatus(id: string, status: PostStatus): Promise<PostDetail | null>;
  /** The cafes whose name or city has the text, by name (at most 25). */
  /** The cafes by name, 25 at most (the picker), or `limit`. */
  cafes(q?: string, limit?: number): Promise<CafeSummary[]>;
  cafe(id: string): Promise<CafeDetail | null>;
  /**
   * Makes a cafe (id null) or replaces all the fields of one: a field that is not given is
   * cleared. Null when no cafe has the id. Throws `CafeTaken`.
   */
  saveCafe(id: string | null, input: CafeInput): Promise<CafeDetail | null>;
  /** Gives the post a cafe, or none. Null when no post has the id. */
  setCafe(id: string, cafeId: string | null): Promise<PostDetail | null>;
  /** Adds a photo after the last one. */
  addPhoto(id: string, photo: NewPhoto): Promise<PostDetail | null>;
  /** Null when the post has no such photo. */
  setPhotoCaption(
    id: string,
    photoId: string,
    caption: string | null,
  ): Promise<PostDetail | null>;
  /** Puts the photos in this order: the ids of all the photos of the post. */
  orderPhotos(id: string, order: string[]): Promise<PostDetail | null>;
  /** Deletes the photo, and gives its URL. Null when the post has no such photo. */
  removePhoto(
    id: string,
    photoId: string,
  ): Promise<{ post: PostDetail; url: string } | null>;
  /** Adds a voice take after the last one. */
  addNarration(id: string, take: NewNarration): Promise<PostDetail | null>;
  /** Null when the post has no such take. */
  setTranscript(
    id: string,
    narrationId: string,
    transcript: string | null,
    status: NarrationStatus,
  ): Promise<PostDetail | null>;
  setInstagram(id: string, ig: IgState): Promise<PostDetail | null>;
  /**
   * Takes the post for one step of its publish. False when another step has it, or no post has
   * this id. The claim ends with `releasePublish`, or after PUBLISH_CLAIM_MS.
   */
  claimPublish(id: string): Promise<boolean>;
  releasePublish(id: string): Promise<void>;
  /** "Post later": sets the time (null: none). It clears the last error. */
  schedule(id: string, at: string | null): Promise<PostDetail | null>;
  /** Keeps why the runner could not publish the post. */
  setPublishError(id: string, error: string): Promise<PostDetail | null>;
  /** Adds a like of the Ask phase, in one write. Null when no post has this id. */
  addLike(id: string, like: Like): Promise<Interview | null>;
  /**
   * Counts one more question of the Interviewer, in one write. Null when no post has this id,
   * or when the post has `max` questions already.
   */
  addQuestion(id: string, max: number): Promise<Interview | null>;
  /** Deletes the post, its photos and its voice takes (rows only). Null when no such post. */
  remove(id: string): Promise<{ id: string } | null>;
  /**
   * The calendar from `from` to `to` (YYYY-MM-DD, both days in): each post that is not archived,
   * once. A draft with a "Post later" time is on that day; the others are on the day of the visit.
   */
  calendar(from: string, to: string): Promise<CalendarEntry[]>;
  /** The published reviews with a caption, the newest visit first: the voice of the polish. */
  reviews(limit: number): Promise<Review[]>;
  /** The ids of the drafts whose time is at `now` or before, the oldest time first. */
  due(now: Date): Promise<string[]>;
}

/** Longer than the longest step of a publish (CALL_LIMIT_MS in server/ig-publish.ts). */
export const PUBLISH_CLAIM_MS = 10 * 60_000;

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

const EMPTY_INTERVIEW = JSON.stringify({ likes: [], asked: 0 });

/** The interview of a post, or an empty one. */
const interviewOf = (p: PostDetail): Interview =>
  p.interview ?? { likes: [], asked: 0 };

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
  publish_at: null,
  publish_error: null,
  cafe: null,
  photos: Array.from({ length: r.photos }, (_, i) => ({
    id: `${r.id}-photo-${i + 1}`,
    url:
      i === 0 && r.cover
        ? r.cover
        : `https://blob.example/${r.id}-${i + 1}.jpg`,
    caption: null,
    width: null,
    height: null,
    media_type: null,
    poster_url: null,
  })),
  narrations: [],
  instagram: { ...NO_INSTAGRAM_YET },
  created_by: null,
  source: r.source ?? 'studio',
});

const isClip = (p: Pick<PhotoDetail, 'media_type'>) =>
  (p.media_type ?? '').startsWith('video/');

/** The cover: the first photo, or the still of a clip. Never the clip: it is not an image. */
const coverOf = (photos: PhotoDetail[]) => {
  const first = photos.find((p) => !isClip(p) || p.poster_url);
  return first ? (isClip(first) ? first.poster_url : first.url) : null;
};

/** The day of a post in the calendar (memory store). */
const entryOf = (p: PostDetail): CalendarEntry => {
  const scheduled = p.status === 'draft' && p.publish_at !== null;
  return {
    id: p.id,
    title: p.title,
    status: p.status,
    cover: p.photos[0]?.url ?? null,
    date: scheduled ? p.publish_at!.slice(0, 10) : p.visited_on,
    kind: scheduled ? 'scheduled' : 'visit',
  };
};

const sortEntries = (entries: CalendarEntry[]) =>
  entries.sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
  );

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
  cover: coverOf(p.photos),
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
  const cafes: CafeDetail[] = [];
  const cafeOf = new Map<string, string | null>();
  let next = 0;
  const summary = (c: CafeDetail | undefined): CafeSummary | null =>
    c
      ? {
          id: c.id,
          name: c.name,
          city: c.city ?? null,
          country: c.country ?? null,
          pinned: c.pinned,
        }
      : null;
  const toCafe = (id: string, input: CafeInput): CafeDetail => {
    const c: CafeDetail = { id, name: input.name, pinned: false };
    for (const k of CAFE_FIELDS)
      if (input[k] != null && input[k] !== '')
        Object.assign(c, { [k]: input[k] });
    c.pinned = placed(c);
    return c;
  };
  const sameCafe = (input: CafeInput, id = '') =>
    cafes.find(
      (c) =>
        c.id !== id &&
        c.name === input.name &&
        (c.city ?? null) === (input.city ?? null),
    );
  /** The review skill: a cafe of the same name and city takes the new values. */
  const upsert = (input: CafeInput): CafeDetail => {
    const old = sameCafe(input);
    if (!old) {
      const c = toCafe(`cafe-${++next}`, input);
      cafes.push(c);
      return c;
    }
    const merged = toCafe(old.id, { ...old, ...input });
    cafes.splice(cafes.indexOf(old), 1, merged);
    return merged;
  };
  const posts = rows.map((r) => {
    const post = fromRow(r);
    cafeOf.set(
      r.id,
      r.cafe
        ? upsert({
            name: r.cafe,
            ...(r.city ? { city: r.city } : {}),
            ...(r.country ? { country: r.country } : {}),
            ...(r.pinned ? { continent: 'Somewhere', lat: 0, lng: 0 } : {}),
          }).id
        : null,
    );
    return post;
  });
  const withCafe = (p: PostDetail): PostDetail => ({
    ...p,
    cafe: summary(cafes.find((c) => c.id === cafeOf.get(p.id))),
  });
  const find = (id: string) => posts.find((p) => p.id === id);
  const checkSlug = (slug: string | undefined, id: string) => {
    if (slug && posts.some((p) => p.slug === slug && p.id !== id))
      throw new SlugTaken(slug);
  };
  const copy = (p: PostDetail | undefined) =>
    Promise.resolve(p ? structuredClone(withCafe(p)) : null);
  const claims = new Map<string, number>();
  return {
    list({ status, q }) {
      const words = q?.trim().toLowerCase();
      const list = posts
        .map((p) => toRow(withCafe(p)))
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
    create(fields, cafe, { createdBy, source }) {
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
          publish_at: null,
          publish_error: null,
          photos: [],
          cafe: null,
          narrations: [],
          instagram: { ...NO_INSTAGRAM_YET },
          created_by: createdBy,
          source,
        },
        fields,
      );
      posts.push(post);
      cafeOf.set(post.id, cafe ? upsert(cafe).id : null);
      return copy(post) as Promise<PostDetail>;
    },
    update(id, fields) {
      const i = posts.findIndex((p) => p.id === id);
      if (i < 0) return copy(undefined);
      checkSlug(fields.slug, id);
      posts[i] = applyFields(posts[i]!, fields);
      return copy(posts[i]);
    },
    reassign(from, to) {
      for (const p of posts) if (p.created_by === from) p.created_by = to;
      return Promise.resolve();
    },
    setStatus(id, status) {
      const post = find(id);
      if (!post) return copy(undefined);
      Object.assign(post, { status, publish_at: null, publish_error: null });
      if (status === 'published') post.published_at ??= NOW();
      return copy(post);
    },
    cafes(q, limit = 25) {
      const words = q?.trim().toLowerCase() ?? '';
      return Promise.resolve(
        cafes
          .filter((c) =>
            [c.name, c.city ?? ''].some((t) => t.toLowerCase().includes(words)),
          )
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, limit)
          .map((c) => summary(c)!),
      );
    },
    cafe: (id) =>
      Promise.resolve(structuredClone(cafes.find((c) => c.id === id) ?? null)),
    saveCafe(id, input) {
      const i = id ? cafes.findIndex((c) => c.id === id) : cafes.length;
      if (i < 0) return Promise.resolve(null);
      if (sameCafe(input, id ?? '')) throw new CafeTaken(input);
      const c = toCafe(id ?? `cafe-${++next}`, input);
      cafes.splice(i, id ? 1 : 0, c);
      return Promise.resolve(structuredClone(c));
    },
    setCafe(id, cafeId) {
      const post = find(id);
      if (post) cafeOf.set(id, cafeId);
      return copy(post);
    },
    addPhoto(id, photo) {
      const post = find(id);
      post?.photos.push({
        id: `photo-${++next}`,
        ...photo,
        media_type: photo.media_type ?? null,
        poster_url: photo.poster_url ?? null,
      });
      return copy(post);
    },
    addNarration(id, take) {
      const post = find(id);
      post?.narrations.push({
        id: `take-${++next}`,
        ...take,
        transcript: null,
        status: 'uploaded',
      });
      return copy(post);
    },
    setTranscript(id, narrationId, transcript, status) {
      const take = find(id)?.narrations.find((n) => n.id === narrationId);
      if (take) Object.assign(take, { transcript, status });
      return copy(take && find(id));
    },
    setInstagram(id, ig) {
      const post = find(id);
      if (post) post.instagram = structuredClone(ig);
      return copy(post);
    },
    claimPublish(id) {
      if (!find(id) || (claims.get(id) ?? 0) > Date.now())
        return Promise.resolve(false);
      claims.set(id, Date.now() + PUBLISH_CLAIM_MS);
      return Promise.resolve(true);
    },
    releasePublish(id) {
      claims.delete(id);
      return Promise.resolve();
    },
    schedule(id, at) {
      const post = find(id);
      if (post) Object.assign(post, { publish_at: at, publish_error: null });
      return copy(post);
    },
    setPublishError(id, error) {
      const post = find(id);
      if (post) post.publish_error = error;
      return copy(post);
    },
    addLike(id, like) {
      const post = find(id);
      if (!post) return Promise.resolve(null);
      post.interview = interviewOf(post);
      post.interview.likes.push(structuredClone(like));
      return Promise.resolve(structuredClone(post.interview));
    },
    addQuestion(id, max) {
      const post = find(id);
      if (!post || interviewOf(post).asked >= max) return Promise.resolve(null);
      post.interview = interviewOf(post);
      post.interview.asked++;
      return Promise.resolve(structuredClone(post.interview));
    },
    remove(id) {
      const i = posts.findIndex((p) => p.id === id);
      if (i < 0) return Promise.resolve(null);
      posts.splice(i, 1);
      cafeOf.delete(id);
      return Promise.resolve({ id });
    },
    calendar(from, to) {
      return Promise.resolve(
        sortEntries(
          posts
            .filter((p) => p.status !== 'archived')
            .map((p) => entryOf(p))
            .filter((e) => e.date >= from && e.date <= to),
        ),
      );
    },
    reviews(limit) {
      return Promise.resolve(
        posts
          .filter((p) => p.status === 'published' && p.caption.trim())
          .sort((a, b) => b.visited_on.localeCompare(a.visited_on))
          .slice(0, limit)
          .map(({ title, caption, story }) => ({ title, caption, story })),
      );
    },
    due(now) {
      return Promise.resolve(
        posts
          .filter(
            (p) =>
              p.status === 'draft' &&
              p.publish_at !== null &&
              Date.parse(p.publish_at) <= now.getTime(),
          )
          .sort((a, b) => a.publish_at!.localeCompare(b.publish_at!))
          .map((p) => p.id),
      );
    },
    setPhotoCaption(id, photoId, caption) {
      const photo = find(id)?.photos.find((p) => p.id === photoId);
      if (photo) photo.caption = caption;
      return copy(photo && find(id));
    },
    orderPhotos(id, order) {
      const post = find(id);
      if (post)
        post.photos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      return copy(post);
    },
    async removePhoto(id, photoId) {
      const post = find(id);
      const photo = post?.photos.find((p) => p.id === photoId);
      if (!post || !photo) return null;
      post.photos = post.photos.filter((p) => p !== photo);
      return { post: (await copy(post))!, url: photo.url };
    },
  };
}

type Row = Record<string, unknown>;
const text = (v: unknown) => (typeof v === 'string' ? v : null);

export function neonPosts(databaseUrl: string): PostsStore {
  const sql = connect(databaseUrl);
  return {
    async list({ status, q }) {
      // shortcut: substring match over about 130 posts; use the posts_search index (Scribe) when it grows.
      const like = q?.trim()
        ? `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`
        : null;
      const rows = await sql`
        select p.id, p.slug, p.title, p.caption, p.status, p.rating,
          to_char(p.visited_on, 'YYYY-MM-DD') as visited, p.story is not null as has_story,
          (c.lat is not null and c.lng is not null and c.city is not null
            and c.country is not null and c.continent is not null) as pinned,
          c.name as cafe, c.city, c.country,
          (select count(*) from photos ph where ph.post_id = p.id)::int as photos,
          (select case when ph.media_type like 'video/%' then ph.poster_url
              else coalesce(ph.blob_url, ph.source_url) end from photos ph
            where ph.post_id = p.id
              and (ph.media_type is null or ph.media_type not like 'video/%'
                or ph.poster_url is not null)
            order by ph.position limit 1) as cover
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
    async create(fields, cafe, { createdBy, source }) {
      const post = [
        fields.slug,
        fields.title,
        fields.visited_on,
        fields.rating ?? null,
        fields.caption ?? '',
        fields.story || null,
        fields.tasting ? JSON.stringify(fields.tasting) : null,
        createdBy,
        source,
      ];
      const insertPost = (cafeId: string) => `
        insert into posts (slug, title, visited_on, rating, caption, story, tasting, created_by,
          source, cafe_id)
        values ($1, $2, $3::date, $4, $5, to_jsonb($6::text), $7::jsonb, $8::uuid, $9, ${cafeId})
        returning id`;
      const rows = await slugSafe(fields.slug, () =>
        cafe
          ? sql.query(
              `with c as (
                insert into cafes (name, instagram, website, address, neighbourhood, city,
                  country, continent, lat, lng)
                values ($10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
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
    async cafes(q, limit = 25) {
      const rows = await sql.query(
        `select c.id, c.name, c.city, c.country, ${PLACED} as pinned from cafes c
        where $1 = '' or c.name ilike $2 or c.city ilike $2
        order by c.name limit $3`,
        [
          q?.trim() ?? '',
          `%${(q ?? '').trim().replace(/[%_\\]/g, '\\$&')}%`,
          limit,
        ],
      );
      return rows.map((r) => ({
        id: String(r['id']),
        name: String(r['name']),
        city: text(r['city']),
        country: text(r['country']),
        pinned: r['pinned'] === true,
      }));
    },
    async cafe(id) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(`select * from cafes where id = $1`, [id]);
      return rows[0] ? toCafe(rows[0]) : null;
    },
    async saveCafe(id, input) {
      if (id !== null && !UUID.test(id)) return null;
      const values = CAFE_FIELDS.map((k) =>
        input[k] === '' || input[k] === undefined ? null : input[k],
      );
      // An update has the id as $1, so its values start at $2.
      const marks = CAFE_FIELDS.map((_, i) => `$${i + (id === null ? 1 : 2)}`);
      try {
        const rows = await sql.query(
          id === null
            ? `insert into cafes (${CAFE_FIELDS.join(', ')}) values (${marks.join(', ')})
              returning *`
            : `update cafes set ${CAFE_FIELDS.map((k, i) => `${k} = ${marks[i]}`).join(', ')}
              where id = $1 returning *`,
          id === null ? values : [id, ...values],
        );
        return rows[0] ? toCafe(rows[0]) : null;
      } catch (error) {
        if ((error as { code?: string }).code === '23505')
          throw new CafeTaken(input);
        throw error;
      }
    },
    async setCafe(id, cafeId) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set cafe_id = $2, updated_at = now() where id = $1 returning id`,
        [id, cafeId],
      );
      return rows.length ? get(id) : null;
    },
    async addPhoto(id, photo) {
      if (!UUID.test(id)) return null;
      await sql.query(
        `insert into photos (post_id, position, blob_url, source_url, caption, width, height,
          media_type, poster_url)
        select $1, coalesce(max(position), 0) + 1, $2, $2, $3, $4, $5, $6, $7
        from photos where post_id = $1`,
        [
          id,
          photo.url,
          photo.caption,
          photo.width,
          photo.height,
          photo.media_type ?? null,
          photo.poster_url ?? null,
        ],
      );
      return get(id);
    },
    async addNarration(id, take) {
      if (!UUID.test(id)) return null;
      await sql.query(
        `insert into narrations (post_id, blob_url, media_type, duration_seconds)
        select id, $2, $3, $4 from posts where id = $1`,
        [id, take.url, take.media_type, take.duration_seconds],
      );
      return get(id);
    },
    async setTranscript(id, narrationId, transcript, status) {
      if (!UUID.test(id) || !UUID.test(narrationId)) return null;
      const rows = await sql.query(
        `update narrations set transcript = $3, status = $4
        where id = $2 and post_id = $1 returning id`,
        [id, narrationId, transcript, status],
      );
      return rows.length ? get(id) : null;
    },
    async setInstagram(id, ig) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set ig_children = $2, ig_container_id = $3, ig_media_id = $4,
          ig_permalink = $5, ig_made_from = $6, updated_at = now()
        where id = $1 returning id`,
        [
          id,
          ig.children,
          ig.container,
          ig.media,
          ig.permalink,
          ig.made ?? null,
        ],
      );
      return rows.length ? get(id) : null;
    },
    // One statement, so only one of two publishes at the same time gets the post.
    async claimPublish(id) {
      if (!UUID.test(id)) return false;
      const rows = await sql.query(
        `update posts set publish_claimed_until = now() + $2 * interval '1 millisecond'
        where id = $1 and coalesce(publish_claimed_until, '-infinity') < now() returning id`,
        [id, PUBLISH_CLAIM_MS],
      );
      return rows.length > 0;
    },
    async releasePublish(id) {
      await sql`update posts set publish_claimed_until = null where id = ${id}`;
    },
    async setPhotoCaption(id, photoId, caption) {
      if (!UUID.test(id) || !UUID.test(photoId)) return null;
      const rows = await sql.query(
        `update photos set caption = $3 where id = $2 and post_id = $1 returning id`,
        [id, photoId, caption],
      );
      return rows.length ? get(id) : null;
    },
    async orderPhotos(id, order) {
      if (!UUID.test(id) || !order.every((o) => UUID.test(o))) return null;
      // (post_id, position) is unique at each row: move all out of the way, then in place.
      await sql.transaction([
        sql`update photos set position = -position - 1 where post_id = ${id}`,
        sql`update photos set position = o.n
          from unnest(${order}::uuid[]) with ordinality as o(id, n)
          where photos.id = o.id and photos.post_id = ${id}`,
      ]);
      return get(id);
    },
    async removePhoto(id, photoId) {
      if (!UUID.test(id) || !UUID.test(photoId)) return null;
      const rows = await sql.query(
        `delete from photos where id = $2 and post_id = $1
        returning coalesce(blob_url, source_url) as url`,
        [id, photoId],
      );
      const post = rows.length ? await get(id) : null;
      return post ? { post, url: String(rows[0]!['url']) } : null;
    },
    async reassign(from, to) {
      await sql`update posts set created_by = ${to} where created_by = ${from}`;
    },
    async schedule(id, at) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set publish_at = $2, publish_error = null, updated_at = now()
        where id = $1 returning id`,
        [id, at],
      );
      return rows.length ? get(id) : null;
    },
    async setPublishError(id, error) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set publish_error = $2 where id = $1 returning id`,
        [id, error],
      );
      return rows.length ? get(id) : null;
    },
    // One statement each, so two taps at the same time both stay.
    async addLike(id, like) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set interview = jsonb_set(coalesce(interview, $3::jsonb), '{likes}',
          coalesce(interview->'likes', '[]'::jsonb) || $2::jsonb)
        where id = $1 returning interview`,
        [id, JSON.stringify([like]), EMPTY_INTERVIEW],
      );
      return rows.length ? (rows[0]!['interview'] as Interview) : null;
    },
    async addQuestion(id, max) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set interview = jsonb_set(coalesce(interview, $3::jsonb), '{asked}',
          to_jsonb(coalesce((interview->>'asked')::int, 0) + 1))
        where id = $1 and coalesce((interview->>'asked')::int, 0) < $2 returning interview`,
        [id, max, EMPTY_INTERVIEW],
      );
      return rows.length ? (rows[0]!['interview'] as Interview) : null;
    },
    async remove(id) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        'delete from posts where id = $1 returning id',
        [id],
      );
      return rows.length ? { id } : null;
    },
    async calendar(from, to) {
      const rows = await sql.query(
        `select p.id, p.title, p.status,
          case when p.status = 'draft' and p.publish_at is not null
            then to_char(p.publish_at at time zone 'UTC', 'YYYY-MM-DD')
            else to_char(p.visited_on, 'YYYY-MM-DD') end as date,
          (p.status = 'draft' and p.publish_at is not null) as scheduled,
          (select coalesce(ph.blob_url, ph.source_url) from photos ph
            where ph.post_id = p.id order by ph.position limit 1) as cover
        from posts p
        where p.status <> 'archived' and (
          (p.status = 'draft' and p.publish_at is not null
            and (p.publish_at at time zone 'UTC')::date between $1::date and $2::date)
          or (not (p.status = 'draft' and p.publish_at is not null)
            and p.visited_on between $1::date and $2::date))`,
        [from, to],
      );
      return sortEntries(
        rows.map((r) => ({
          id: String(r['id']),
          title: String(r['title']),
          status: r['status'] as PostStatus,
          cover: text(r['cover']),
          date: String(r['date']),
          kind: r['scheduled'] === true ? 'scheduled' : 'visit',
        })),
      );
    },
    async reviews(limit) {
      const rows = await sql.query(
        `select title, caption, story #>> '{}' as story from posts
        where status = 'published' and btrim(caption) <> ''
        order by visited_on desc, published_at desc nulls last
        limit $1`,
        [limit],
      );
      return rows.map((r) => ({
        title: String(r['title']),
        caption: String(r['caption']),
        story: text(r['story']),
      }));
    },
    async due(now) {
      const rows = await sql.query(
        `select id from posts where status = 'draft' and publish_at <= $1
        order by publish_at`,
        [now.toISOString()],
      );
      return rows.map((r) => String(r['id']));
    },
    async setStatus(id, status) {
      if (!UUID.test(id)) return null;
      const rows = await sql.query(
        `update posts set status = $2, updated_at = now(), publish_at = null,
          publish_error = null,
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
        c.id as cafe_id, c.name as cafe_name, c.city, c.country, ${PLACED} as pinned,
        coalesce((select json_agg(json_build_object(
            'id', ph.id, 'url', coalesce(ph.blob_url, ph.source_url), 'caption', ph.caption,
            'width', ph.width, 'height', ph.height, 'media_type', ph.media_type,
            'poster_url', ph.poster_url) order by ph.position)
          from photos ph where ph.post_id = p.id), '[]') as photos,
        coalesce((select json_agg(json_build_object(
            'id', n.id, 'url', n.blob_url, 'media_type', n.media_type,
            'duration_seconds', n.duration_seconds, 'transcript', n.transcript,
            'status', n.status) order by n.created_at)
          from narrations n where n.post_id = p.id), '[]') as narrations,
        p.ig_children, p.ig_container_id, p.ig_media_id, p.ig_permalink, p.ig_made_from,
        p.created_by,
        p.source,
        to_char(p.publish_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as publish_at,
        p.publish_error, p.interview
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
            id: String(r['cafe_id']),
            name: r['cafe_name'] as string,
            city: text(r['city']),
            country: text(r['country']),
            pinned: r['pinned'] === true,
          }
        : null,
      photos: r['photos'] as PostDetail['photos'],
      narrations: r['narrations'] as PostDetail['narrations'],
      instagram: {
        children: (r['ig_children'] as string[] | null) ?? [],
        container: text(r['ig_container_id']),
        media: text(r['ig_media_id']),
        permalink: text(r['ig_permalink']),
        made: text(r['ig_made_from']),
      },
      created_by: text(r['created_by']),
      source: r['source'] as PostSource,
      publish_at: text(r['publish_at']),
      publish_error: text(r['publish_error']),
      ...(r['interview'] ? { interview: r['interview'] as Interview } : {}),
    };
  }
}

/** A cafes row as a cafe detail, with no null field. */
function toCafe(r: Row): CafeDetail {
  const c = { id: String(r['id']), name: String(r['name']) } as CafeDetail;
  for (const k of CAFE_FIELDS.slice(1))
    if (r[k] != null) Object.assign(c, { [k]: r[k] });
  c.pinned = placed(c);
  return c;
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
