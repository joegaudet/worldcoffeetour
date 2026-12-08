// The JSON API of the studio app. The mount in app.ts puts the studio sign-in in front of it.
// It checks each body with the JSON Schemas of app/schema, which the studio forms also use.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { Validator } from '@cfworker/json-schema';
import postSchema from '../app/schema/post.json';
import cafeSchema from '../app/schema/cafe.json';
import { noFiles, type PhotoFiles } from './blob-files';
import { NO_INSTAGRAM, type SyncResult } from './ig-sync';
import { memoryStore, type CommunityStore } from './community-store';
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

const isSize = (v: unknown) =>
  v === undefined || v === null || (Number.isInteger(v) && (v as number) > 0);

/** A caption: text, or null when it is empty. Undefined when it is not text. */
const captionOf = (v: unknown): string | null | undefined =>
  v === undefined || v === null
    ? null
    : typeof v === 'string' && v.length <= 500
      ? v.trim() || null
      : undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createStudioApi({
  posts,
  files = noFiles,
  instagram,
  comments = memoryStore(),
  onChange = () => {},
}: {
  /** The comments of the readers, and their cafe suggestions. */
  comments?: CommunityStore;
  /** Runs the Instagram sync. Undefined: not set up. */
  instagram?: () => Promise<SyncResult>;
  posts: PostsStore;
  /** The Blob store of the photos. */
  files?: PhotoFiles;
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

  // The picker asks for 25; the cafes list asks for all, 1000 at most.
  app.get('/cafes', async (c) => {
    const limit = Math.min(Number(c.req.query('limit')) || 25, 1000);
    return c.json({ cafes: await posts.cafes(c.req.query('q'), limit) });
  });
  app.get('/cafes/:id', async (c) => {
    const cafe = await posts.cafe(c.req.param('id'));
    return cafe ? c.json({ cafe }) : c.json({ error: 'No such cafe.' }, 404);
  });
  app.post('/cafes', (c) => saveCafe(c, null));
  // The form sends all the fields: a field that it leaves out is cleared.
  app.put('/cafes/:id', (c) => saveCafe(c, c.req.param('id')));

  // The upload of a photo: @vercel/blob/client asks for a token for one file in the folder of
  // the post. Blob checks the type and the size (server/blob-files.ts).
  app.post('/posts/:id/photos/token', async (c) => {
    const id = c.req.param('id');
    const event = await body(c);
    const pathname = (event?.['payload'] as { pathname?: unknown } | undefined)
      ?.pathname;
    const folder = `posts/${id}/`;
    if (
      event?.['type'] !== 'blob.generate-client-token' ||
      typeof pathname !== 'string' ||
      !pathname.startsWith(folder) ||
      !/^[A-Za-z0-9][\w-]*(\.[\w-]+)*$/.test(pathname.slice(folder.length))
    )
      return c.json({ error: `Upload one file to ${folder}<name>.` }, 400);
    if (!(await posts.get(id))) return notFound(c);
    return c.json({ clientToken: await files.token(pathname) });
  });

  app.post('/posts/:id/photos', async (c) => {
    const id = c.req.param('id');
    const input = await body(c);
    const url = typeof input?.['url'] === 'string' ? input['url'] : '';
    const caption = captionOf(input?.['caption']);
    const inFolder =
      files.host !== '' &&
      url.startsWith(`https://${files.host}/posts/${id}/`) &&
      !url.includes('..');
    if (
      !inFolder ||
      !isSize(input?.['width']) ||
      !isSize(input?.['height']) ||
      caption === undefined
    )
      return c.json(
        {
          error:
            'Give the url of a file in the Blob folder of the post, its width and height, and a caption of 500 characters or fewer.',
        },
        400,
      );
    const post = await posts.addPhoto(id, {
      url,
      width: (input?.['width'] as number | undefined) ?? null,
      height: (input?.['height'] as number | undefined) ?? null,
      caption,
    });
    if (!post) return notFound(c);
    onChange();
    return c.json(show(post), 201);
  });

  app.patch('/posts/:id/photos', async (c) => {
    const order = (await body(c))?.['order'];
    const post = await posts.get(c.req.param('id'));
    if (!post) return notFound(c);
    const ids = post.photos.map((p) => p.id);
    if (
      !Array.isArray(order) ||
      order.length !== ids.length ||
      new Set(order).size !== ids.length ||
      !order.every((o) => ids.includes(o as string))
    )
      return c.json({ error: 'Give the order: each photo id once.' }, 400);
    const updated = await posts.orderPhotos(post.id, order as string[]);
    if (!updated) return notFound(c);
    onChange();
    return c.json(show(updated));
  });

  app.patch('/posts/:id/photos/:photoId', async (c) => {
    const caption = captionOf((await body(c))?.['caption']);
    if (caption === undefined)
      return c.json({ error: 'A caption has 500 characters or fewer.' }, 400);
    const post = await posts.setPhotoCaption(
      c.req.param('id'),
      c.req.param('photoId'),
      caption,
    );
    if (!post) return c.json({ error: 'No such photo.' }, 404);
    onChange();
    return c.json(show(post));
  });

  app.delete('/posts/:id/photos/:photoId', async (c) => {
    const removed = await posts.removePhoto(
      c.req.param('id'),
      c.req.param('photoId'),
    );
    if (!removed) return c.json({ error: 'No such photo.' }, 404);
    onChange();
    // Only a file of the studio store is deleted. A failed delete leaves a file with no photo,
    // which is better than a photo with no file.
    if (files.host && removed.url.startsWith(`https://${files.host}/`))
      await files.remove(removed.url).catch((error: unknown) => {
        console.error('The Blob delete failed', removed.url, error);
      });
    return c.json(show(removed.post));
  });

  // The moderation of the readers' comments (studio/comments-page.gts).
  app.get('/comments', async (c) => {
    const [pending, approved, suggestions] = await Promise.all([
      comments.pendingComments(),
      comments.newestApprovedComments(100),
      comments.newestSuggestions(100),
    ]);
    return c.json({ pending, approved, suggestions });
  });

  // The badge of the sidebar.
  app.get('/comments/count', async (c) =>
    c.json({ pending: (await comments.pendingComments()).length }),
  );

  app.patch('/comments/:id', async (c) => {
    const id = c.req.param('id');
    const state = (await body(c))?.['state'];
    if (state !== 'approved' && state !== 'removed')
      return c.json({ error: 'The state must be approved or removed.' }, 400);
    // The ids are UUIDs: Postgres refuses any other text.
    if (!UUID.test(id) || !(await comments.setCommentState(id, state)))
      return c.json({ error: 'No such comment.' }, 404);
    return c.json({ ok: true });
  });

  // The "Check Instagram" button of the studio: the same sync as the daily cron.
  app.post('/instagram/sync', async (c) => {
    if (!instagram) return c.json({ error: NO_INSTAGRAM }, 503);
    try {
      const result = await instagram();
      if (result.added.length) onChange();
      return c.json(result);
    } catch (error) {
      return c.json({ error: (error as Error).message }, 502);
    }
  });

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
