// The community data: reader comments, cafe suggestions and the rate limit, on Neon or in memory.
import { neon } from '@neondatabase/serverless';

export type CommentState = 'pending' | 'approved' | 'removed';
export type RateKind = 'comment' | 'suggestion' | 'login';

export interface PublicComment {
  id: string;
  name: string;
  body: string;
  createdAt: string;
}

/** A comment in the studio, with the post that it is on. */
export interface StudioComment extends PublicComment {
  postSlug: string;
  postTitle: string;
}

export interface Suggestion {
  id: string;
  name: string;
  city: string;
  order: string;
  createdAt: string;
}

export interface CommunityStore {
  /** The id of the published post with this slug, or null. */
  publishedPostId(slug: string): Promise<string | null>;
  /** The approved comments of a post, oldest first. */
  approvedComments(postId: string): Promise<PublicComment[]>;
  addComment(input: {
    postId: string;
    name: string;
    body: string;
  }): Promise<PublicComment>;
  addSuggestion(input: {
    name: string;
    city: string;
    order: string;
    ipHash: string;
  }): Promise<Suggestion>;
  /**
   * Records one event for the IP hash when it has fewer than `limit` events of this kind in the last hour.
   * Gives null when it records the event, else the seconds until the oldest event leaves the hour.
   */
  rateHit(
    ipHash: string,
    kind: RateKind,
    limit: number,
  ): Promise<number | null>;
  pendingComments(): Promise<StudioComment[]>;
  newestApprovedComments(limit: number): Promise<StudioComment[]>;
  newestSuggestions(limit: number): Promise<Suggestion[]>;
  /** Gives false when there is no comment with this id. */
  setCommentState(id: string, state: CommentState): Promise<boolean>;
}

const HOUR_MS = 3_600_000;

type Row = Record<string, unknown>;
const iso = (value: unknown) =>
  value instanceof Date
    ? value.toISOString()
    : new Date(String(value)).toISOString();

const toComment = (row: Row): StudioComment => ({
  id: String(row['id']),
  name: String(row['author_name']),
  body: String(row['body']),
  createdAt: iso(row['created_at']),
  postSlug: String(row['slug']),
  postTitle: String(row['title']),
});

const toSuggestion = (row: Row): Suggestion => ({
  id: String(row['id']),
  name: String(row['cafe_name']),
  city: String(row['city']),
  order: String(row['order_note']),
  createdAt: iso(row['created_at']),
});

/** The store on Neon (HTTP driver, as in data.ts). */
export function neonStore(databaseUrl: string): CommunityStore {
  const sql = neon(databaseUrl);
  const studioComments = (rows: Row[]) => rows.map(toComment);
  return {
    async publishedPostId(slug) {
      const rows =
        await sql`select id from posts where slug = ${slug} and status = 'published'`;
      return rows[0] ? String(rows[0]['id']) : null;
    },
    async approvedComments(postId) {
      const rows = await sql`
        select id, author_name, body, created_at from comments
        where post_id = ${postId} and state = 'approved'
        order by created_at, id`;
      return rows.map((row) => {
        const { id, name, body, createdAt } = toComment(row);
        return { id, name, body, createdAt };
      });
    },
    async addComment({ postId, name, body }) {
      const [row] = await sql`
        insert into comments (post_id, author_name, body) values (${postId}, ${name}, ${body})
        returning id, author_name, body, created_at`;
      const { id, createdAt } = toComment(row!);
      return { id, name, body, createdAt };
    },
    async addSuggestion({ name, city, order, ipHash }) {
      const [row] = await sql`
        insert into suggestions (cafe_name, city, order_note, ip_hash)
        values (${name}, ${city}, ${order}, ${ipHash})
        returning id, cafe_name, city, order_note, created_at`;
      return toSuggestion(row!);
    },
    // shortcut: the count and the insert can race when two calls come at the same time,
    // so a burst can pass the limit by a few. Use an advisory lock if spam gets through.
    async rateHit(ipHash, kind, limit) {
      const [row] = await sql`
        with recent as (
          select at from rate_events
          where ip_hash = ${ipHash} and kind = ${kind} and at > now() - interval '1 hour'
        ), added as (
          insert into rate_events (ip_hash, kind)
          select ${ipHash}, ${kind} where (select count(*) from recent) < ${limit}
          returning id
        )
        select (select count(*) from added)::int as added,
          ceil(extract(epoch from (select min(at) from recent) + interval '1 hour' - now()))::int as retry`;
      return Number(row!['added']) ? null : Math.max(1, Number(row!['retry']));
    },
    async pendingComments() {
      return studioComments(
        await sql`
        select c.id, c.author_name, c.body, c.created_at, p.slug, p.title
        from comments c join posts p on p.id = c.post_id
        where c.state = 'pending' order by c.created_at`,
      );
    },
    async newestApprovedComments(limit) {
      return studioComments(
        await sql`
        select c.id, c.author_name, c.body, c.created_at, p.slug, p.title
        from comments c join posts p on p.id = c.post_id
        where c.state = 'approved' order by c.created_at desc limit ${limit}`,
      );
    },
    async newestSuggestions(limit) {
      const rows = await sql`
        select id, cafe_name, city, order_note, created_at from suggestions
        order by created_at desc limit ${limit}`;
      return rows.map(toSuggestion);
    },
    async setCommentState(id, state) {
      const rows =
        await sql`update comments set state = ${state} where id = ${id} returning id`;
      return rows.length > 0;
    },
  };
}

interface MemoryPost {
  id: string;
  slug: string;
  title: string;
  status: 'draft' | 'published' | 'archived';
}

/** The store in memory, for tests. It follows the rules of the Neon store; `now` sets the clock. */
export function memoryStore({
  posts = [] as MemoryPost[],
  now = () => new Date(),
} = {}) {
  const comments: {
    id: string;
    postId: string;
    name: string;
    body: string;
    state: CommentState;
    at: Date;
  }[] = [];
  const suggestions: (Suggestion & { ipHash: string; at: Date })[] = [];
  const events: { ipHash: string; kind: RateKind; at: Date }[] = [];

  const toStudio = (c: (typeof comments)[number]): StudioComment => {
    const post = posts.find((p) => p.id === c.postId)!;
    return {
      ...toPublic(c),
      postSlug: post.slug,
      postTitle: post.title,
    };
  };
  const toPublic = ({ id, name, body, at }: (typeof comments)[number]) => ({
    id,
    name,
    body,
    createdAt: at.toISOString(),
  });
  const byTime = (a: { at: Date }, b: { at: Date }) =>
    a.at.getTime() - b.at.getTime();
  const strip = ({ id, name, city, order, createdAt }: Suggestion) => ({
    id,
    name,
    city,
    order,
    createdAt,
  });

  const store: CommunityStore = {
    publishedPostId(slug) {
      const post = posts.find(
        (p) => p.slug === slug && p.status === 'published',
      );
      return Promise.resolve(post?.id ?? null);
    },
    approvedComments(postId) {
      return Promise.resolve(
        comments
          .filter((c) => c.postId === postId && c.state === 'approved')
          .sort(byTime)
          .map(toPublic),
      );
    },
    addComment({ postId, name, body }) {
      const comment = {
        id: crypto.randomUUID(),
        postId,
        name,
        body,
        state: 'pending' as const,
        at: now(),
      };
      comments.push(comment);
      return Promise.resolve(toPublic(comment));
    },
    addSuggestion({ name, city, order, ipHash }) {
      const at = now();
      const suggestion = {
        id: crypto.randomUUID(),
        name,
        city,
        order,
        ipHash,
        at,
        createdAt: at.toISOString(),
      };
      suggestions.push(suggestion);
      return Promise.resolve(strip(suggestion));
    },
    rateHit(ipHash, kind, limit) {
      const at = now();
      const recent = events.filter(
        (e) =>
          e.ipHash === ipHash &&
          e.kind === kind &&
          e.at.getTime() > at.getTime() - HOUR_MS,
      );
      if (recent.length < limit) {
        events.push({ ipHash, kind, at });
        return Promise.resolve(null);
      }
      const oldest = Math.min(...recent.map((e) => e.at.getTime()));
      return Promise.resolve(
        Math.max(1, Math.ceil((oldest + HOUR_MS - at.getTime()) / 1000)),
      );
    },
    pendingComments() {
      return Promise.resolve(
        comments
          .filter((c) => c.state === 'pending')
          .sort(byTime)
          .map(toStudio),
      );
    },
    newestApprovedComments(limit) {
      return Promise.resolve(
        comments
          .filter((c) => c.state === 'approved')
          .sort(byTime)
          .reverse()
          .slice(0, limit)
          .map(toStudio),
      );
    },
    newestSuggestions(limit) {
      return Promise.resolve(
        [...suggestions].sort(byTime).reverse().slice(0, limit).map(strip),
      );
    },
    setCommentState(id, state) {
      const comment = comments.find((c) => c.id === id);
      if (comment) comment.state = state;
      return Promise.resolve(Boolean(comment));
    },
  };
  return Object.assign(store, { comments, suggestions, events });
}
