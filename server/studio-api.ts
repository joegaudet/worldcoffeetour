// The JSON API of the studio app. The mount in app.ts puts the studio sign-in in front of it.
// It checks each body with the JSON Schemas of app/schema, which the studio forms also use.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { Validator } from '@cfworker/json-schema';
import postSchema from '../app/schema/post.json';
import cafeSchema from '../app/schema/cafe.json';
import {
  CafeTaken,
  needsOf,
  needsOfDetail,
  POST_STATUSES,
  SlugTaken,
  type CafeInput,
  type PostDetail,
  type PostFields,
  type PostStatus,
  type PostsStore,
} from './posts-store';

const isStatus = (s: unknown): s is PostStatus =>
  (POST_STATUSES as readonly unknown[]).includes(s);

/** The status changes of the workflow. */
const NEXT: Record<PostStatus, PostStatus[]> = {
  draft: ['published'],
  published: ['archived', 'draft'],
  archived: ['draft'],
};

/** What a post needs before a publish. The story is welcome, but not necessary. */
const BLOCKERS = ['title', 'cafe', 'rating'];

interface FieldError {
  path: string;
  message: string;
}

/** The errors of a JSON Schema check, one for each field (`/slug`), or null when it is valid. */
function checker(schema: Record<string, unknown>) {
  const validator = new Validator(schema, '2020-12', false);
  return (value: unknown): FieldError[] | null => {
    const { valid, errors } = validator.validate(value);
    if (valid) return null;
    const byPath = new Map<string, string>();
    for (const e of errors) {
      // Each failed field also fails its parent object ("properties"): keep the field only.
      if (e.keyword === 'properties') continue;
      const path = e.instanceLocation.replace(/^#/, '') || '/';
      if (!byPath.has(path)) byPath.set(path, e.error);
    }
    return [...byPath].map(([path, message]) => ({ path, message }));
  };
}
const checkPost = checker(postSchema);
const checkCafe = checker(cafeSchema);

/** The fields of a post detail that the schema has, with no empty value. */
const fieldsOf = (post: PostDetail): PostFields => ({
  title: post.title,
  slug: post.slug,
  visited_on: post.visited_on,
  ...(post.rating ? { rating: post.rating } : {}),
  ...(post.caption ? { caption: post.caption } : {}),
  ...(post.story ? { story: post.story } : {}),
  ...(post.tasting ? { tasting: post.tasting } : {}),
});

const show = (post: PostDetail) => ({
  post: { ...post, needs: needsOfDetail(post) },
});

async function body(c: Context): Promise<Record<string, unknown> | null> {
  const value: unknown = await c.req.json().catch(() => null);
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function createStudioApi({
  posts,
  onChange = () => {},
}: {
  posts: PostsStore;
  /** Called after each write: the reader's tour must load again. */
  onChange?: () => void;
}) {
  const app = new Hono();
  const invalid = (c: Context, errors: FieldError[]) =>
    c.json({ error: 'The post does not match the schema.', errors }, 400);
  const notFound = (c: Context) => c.json({ error: 'No such post.' }, 404);
  const slugTaken = (c: Context, error: SlugTaken) =>
    c.json({ error: error.message }, 409);
  const badCafe = (c: Context, errors: FieldError[]) =>
    c.json({ error: 'The cafe does not match the schema.', errors }, 400);

  /** Checks a cafe body and saves it (id null: a new cafe). */
  async function saveCafe(c: Context, id: string | null) {
    const input = await body(c);
    const errors = input
      ? checkCafe(input)
      : [{ path: '/', message: 'The body must be a JSON object.' }];
    if (errors) return badCafe(c, errors);
    try {
      const cafe = await posts.saveCafe(id, input as unknown as CafeInput);
      if (!cafe) return c.json({ error: 'No such cafe.' }, 404);
      onChange();
      return c.json({ cafe }, id === null ? 201 : 200);
    } catch (error) {
      if (error instanceof CafeTaken)
        return c.json({ error: error.message }, 409);
      throw error;
    }
  }

  app.get('/cafes', async (c) =>
    c.json({ cafes: await posts.cafes(c.req.query('q')) }),
  );
  app.get('/cafes/:id', async (c) => {
    const cafe = await posts.cafe(c.req.param('id'));
    return cafe ? c.json({ cafe }) : c.json({ error: 'No such cafe.' }, 404);
  });
  app.post('/cafes', (c) => saveCafe(c, null));
  // The form sends all the fields: a field that it leaves out is cleared.
  app.put('/cafes/:id', (c) => saveCafe(c, c.req.param('id')));

  app.put('/posts/:id/cafe', async (c) => {
    const cafeId = (await body(c))?.['cafe_id'];
    if (cafeId !== null && typeof cafeId !== 'string')
      return c.json({ error: 'Give cafe_id: a cafe id, or null.' }, 400);
    if (cafeId !== null && !(await posts.cafe(cafeId)))
      return c.json({ error: 'No such cafe.' }, 400);
    const post = await posts.setCafe(c.req.param('id'), cafeId);
    if (!post) return notFound(c);
    onChange();
    return c.json(show(post));
  });

  app.get('/posts', async (c) => {
    const status = c.req.query('status');
    if (status && !isStatus(status))
      return c.json({ error: 'No such status.' }, 400);
    const list = await posts.list({
      status: isStatus(status) ? status : undefined,
      q: c.req.query('q'),
    });
    return c.json({
      ...list,
      posts: list.posts.map((p) => ({ ...p, needs: needsOf(p) })),
    });
  });

  app.get('/posts/:id', async (c) => {
    const post = await posts.get(c.req.param('id'));
    return post ? c.json(show(post)) : notFound(c);
  });

  // A new draft. The review skill sends one with its cafe (Bearer token).
  app.post('/posts', async (c) => {
    const input = await body(c);
    if (!input)
      return invalid(c, [
        { path: '/', message: 'The body must be a JSON object.' },
      ]);
    const { cafe, ...fields } = input;
    const errors = [
      ...(checkPost(fields) ?? []),
      ...((cafe === undefined ? null : checkCafe(cafe))?.map((e) => ({
        ...e,
        path: `/cafe${e.path === '/' ? '' : e.path}`,
      })) ?? []),
    ];
    if (errors.length) return invalid(c, errors);
    try {
      const post = await posts.create(
        fields as unknown as PostFields,
        cafe as CafeInput | undefined,
      );
      onChange();
      return c.json(show(post), 201);
    } catch (error) {
      if (error instanceof SlugTaken) return slugTaken(c, error);
      throw error;
    }
  });

  app.patch('/posts/:id', async (c) => {
    const input = await body(c);
    if (!input)
      return invalid(c, [
        { path: '/', message: 'The body must be a JSON object.' },
      ]);
    const post = await posts.get(c.req.param('id'));
    if (!post) return notFound(c);
    const errors = checkPost({ ...fieldsOf(post), ...input });
    if (errors) return invalid(c, errors);
    if (
      post.published_at &&
      input['slug'] !== undefined &&
      input['slug'] !== post.slug
    )
      return c.json(
        { error: 'The slug cannot change after the first publish.' },
        409,
      );
    try {
      const updated = await posts.update(post.id, input);
      if (!updated) return notFound(c);
      onChange();
      return c.json(show(updated));
    } catch (error) {
      if (error instanceof SlugTaken) return slugTaken(c, error);
      throw error;
    }
  });

  app.post('/posts/:id/status', async (c) => {
    const to = (await body(c))?.['to'];
    if (!isStatus(to)) return c.json({ error: 'No such status.' }, 400);
    const post = await posts.get(c.req.param('id'));
    if (!post) return notFound(c);
    if (!NEXT[post.status].includes(to))
      return c.json(
        { error: `A ${post.status} post cannot become ${to}.` },
        409,
      );
    const needs = needsOfDetail(post).filter((n) => BLOCKERS.includes(n));
    if (to === 'published' && needs.length)
      return c.json(
        { error: 'The post needs more before it can be published.', needs },
        422,
      );
    const updated = await posts.setStatus(post.id, to);
    if (!updated) return notFound(c);
    onChange();
    return c.json(show(updated));
  });

  return app;
}
