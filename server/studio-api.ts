// The JSON API of the studio app. The mount in app.ts puts the studio sign-in in front of it.
// It checks each body with the JSON Schemas of app/schema, which the studio forms also use.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { Validator } from '@cfworker/json-schema';
import postSchema from '../app/schema/post.json';
import cafeSchema from '../app/schema/cafe.json';
import { noFiles, type PhotoFiles } from './blob-files';
import { memoryStore, type CommunityStore } from './community-store';
import { NO_INSTAGRAM, type IgLedger, type SyncResult } from './ig-sync';
import { IgError, igStep, type IgCall } from './ig-publish';
import type { Narrator } from './narrate';
import { checkVoice, keepRevertible, type Check } from './voice-checks';
import {
  AUDIO_TYPES,
  baseType,
  PHOTO_TYPES,
  UPLOAD_RULES,
  VIDEO_TYPES,
  type UploadKind,
} from './photo-rules';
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
/** The kind of upload that the client asks for in `clientPayload` (photo when it gives none). */
const kindOf = (payload: unknown): UploadKind => {
  try {
    const parsed: unknown = JSON.parse(String(payload));
    const kind =
      parsed && typeof parsed === 'object'
        ? (parsed as { kind?: unknown }).kind
        : undefined;
    return typeof kind === 'string' && kind in UPLOAD_RULES
      ? (kind as UploadKind)
      : 'photo';
  } catch {
    return 'photo';
  }
};

const NO_NARRATOR = 'The narration is not set up on this server.';
/** How many published reviews the polish reads for Joe's voice. */
const REVIEWS = 12;

type Publisher = { call: IgCall; igUserId: string; ledger: IgLedger };

type Refusal = {
  status: 409 | 422;
  body: { error: string; needs?: string[]; checks?: Check[] };
};

/** Why the publish refuses the post now, before any Instagram call; null when it does not. */
function refusal(post: PostDetail): Refusal | null {
  if (post.status === 'archived')
    return {
      status: 409,
      body: { error: 'An archived post cannot be published.' },
    };
  const needs = needsOfDetail(post).filter((n) => BLOCKERS.includes(n));
  if (needs.length)
    return {
      status: 422,
      body: { error: 'The post needs more before it can be published.', needs },
    };
  const failed = checkVoice({
    caption: post.caption,
    story: post.story ?? '',
  }).filter((check) => !check.ok);
  if (!post.instagram.media && (!post.caption.trim() || failed.length))
    return {
      status: 422,
      body: {
        error: 'The caption does not pass the voice checks.',
        checks: failed,
      },
    };
  return null;
}

type Step =
  | { kind: 'working' }
  | { kind: 'done'; post: PostDetail }
  | { kind: 'refused'; status: 404 | 409 | 422 | 502; body: { error: string } };

/**
 * One step of the publish: Instagram first, then the site. The site blockers and the voice
 * checks come before any Instagram call, so a post cannot be on Instagram and stuck as a draft
 * here. The studio button and the runner of "Post later" both use it.
 */
export async function publishStep(
  posts: PostsStore,
  publisher: Publisher,
  id: string,
): Promise<Step> {
  const post = await posts.get(id);
  if (!post)
    return { kind: 'refused', status: 404, body: { error: 'No such post.' } };
  const refused = refusal(post);
  if (refused) return { kind: 'refused', ...refused };
  let ig = post.instagram;
  if (!ig.media) {
    try {
      const step = await igStep(
        { caption: post.caption, media: post.photos },
        ig,
        publisher,
      );
      ig = step.ig;
    } catch (error) {
      if (error instanceof IgError) await posts.setInstagram(post.id, error.ig);
      return {
        kind: 'refused',
        status: 502,
        body: { error: (error as Error).message },
      };
    }
    await posts.setInstagram(post.id, ig);
    if (!ig.media) return { kind: 'working' };
  }
  // The sync ledger, on each call until it has the media: a write that failed before is
  // written now, so the daily sync never imports this post as a second draft.
  const media = ig.media;
  try {
    if (!(await publisher.ledger.known([media])).has(media))
      await publisher.ledger.record(
        {
          id: media,
          caption: post.caption,
          ...(ig.permalink ? { permalink: ig.permalink } : {}),
          timestamp: ig.timestamp ?? new Date().toISOString(),
        },
        post.id,
      );
  } catch (error) {
    return {
      kind: 'refused',
      status: 502,
      body: {
        error: `The post is on Instagram, but the sync ledger failed: ${(error as Error).message} Try again.`,
      },
    };
  }
  const done =
    post.status === 'published'
      ? await posts.get(post.id)
      : await posts.setStatus(post.id, 'published');
  return { kind: 'done', post: done! };
}

/**
 * The runner of "Post later" (/api/cron/publish, every 15 minutes): it publishes each draft whose
 * time has come. Instagram takes a while for a container, so it repeats the step with a pause,
 * within `budgetMs`. A post that is still at work waits for the next run, which resumes from the
 * Instagram state that the step saved.
 */
export async function publishDue(
  { posts, publisher }: { posts: PostsStore; publisher: Publisher },
  {
    now = new Date(),
    pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    budgetMs = 240_000,
  }: {
    now?: Date;
    pause?: (ms: number) => Promise<void>;
    budgetMs?: number;
  } = {},
) {
  const result = {
    published: [] as string[],
    failed: [] as string[],
    waiting: [] as string[],
  };
  const end = Date.now() + budgetMs;
  for (const id of await posts.due(now)) {
    let step = await publishStep(posts, publisher, id);
    while (step.kind === 'working' && Date.now() < end) {
      await pause(5000);
      step = await publishStep(posts, publisher, id);
    }
    if (step.kind === 'done') {
      await posts.schedule(id, null);
      result.published.push(id);
    } else if (step.kind === 'refused') {
      await posts.setPublishError(id, step.body.error);
      result.failed.push(id);
    } else result.waiting.push(id);
  }
  return result;
}

export function createStudioApi({
  posts,
  files = noFiles,
  instagram,
  comments = memoryStore(),
  narrator,
  publisher,
  onChange = () => {},
}: {
  /** The comments of the readers, and their cafe suggestions. */
  comments?: CommunityStore;
  /** Runs the Instagram sync. Undefined: not set up. */
  instagram?: () => Promise<SyncResult>;
  /** Speech to text and the polish (server/narrate.ts). Undefined: not set up. */
  narrator?: Narrator | undefined;
  /** The publish to Instagram (server/ig-publish.ts). Undefined: not set up. */
  publisher?: { call: IgCall; igUserId: string; ledger: IgLedger } | undefined;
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
    const payload = event?.['payload'] as
      { pathname?: unknown; clientPayload?: unknown } | undefined;
    const pathname = payload?.pathname;
    const folder = `posts/${id}/`;
    if (
      event?.['type'] !== 'blob.generate-client-token' ||
      typeof pathname !== 'string' ||
      !pathname.startsWith(folder) ||
      !/^[A-Za-z0-9][\w-]*(\.[\w-]+)*$/.test(pathname.slice(folder.length))
    )
      return c.json({ error: `Upload one file to ${folder}<name>.` }, 400);
    if (!(await posts.get(id))) return notFound(c);
    return c.json({
      clientToken: await files.token(pathname, kindOf(payload?.clientPayload)),
    });
  });

  app.post('/posts/:id/photos', async (c) => {
    const id = c.req.param('id');
    const input = await body(c);
    const url = typeof input?.['url'] === 'string' ? input['url'] : '';
    const caption = captionOf(input?.['caption']);
    const inFolder = (u: string) =>
      files.host !== '' &&
      u.startsWith(`https://${files.host}/posts/${id}/`) &&
      !u.includes('..');
    const mediaType =
      typeof input?.['media_type'] === 'string'
        ? baseType(input['media_type'])
        : null;
    const poster = input?.['poster_url'];
    if (
      !inFolder(url) ||
      (mediaType !== null &&
        ![...PHOTO_TYPES, ...VIDEO_TYPES].includes(mediaType)) ||
      (poster != null && (typeof poster !== 'string' || !inFolder(poster))) ||
      !isSize(input?.['width']) ||
      !isSize(input?.['height']) ||
      caption === undefined
    )
      return c.json(
        {
          error:
            'Give the url of a file in the Blob folder of the post, its width and height, a photo or video media type, a poster in the same folder, and a caption of 500 characters or fewer.',
        },
        400,
      );
    const post = await posts.addPhoto(id, {
      url,
      width: (input?.['width'] as number | undefined) ?? null,
      height: (input?.['height'] as number | undefined) ?? null,
      caption,
      media_type: mediaType,
      poster_url: typeof poster === 'string' ? poster : null,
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

  // A voice take of a capture: the browser uploaded the audio to Blob.
  app.post('/posts/:id/narrations', async (c) => {
    const id = c.req.param('id');
    const input = await body(c);
    const url = typeof input?.['url'] === 'string' ? input['url'] : '';
    const type =
      typeof input?.['media_type'] === 'string'
        ? baseType(input['media_type'])
        : '';
    if (
      !files.host ||
      !url.startsWith(`https://${files.host}/posts/${id}/`) ||
      url.includes('..') ||
      !AUDIO_TYPES.includes(type) ||
      !isSize(input?.['duration_seconds'])
    )
      return c.json(
        {
          error:
            'Give the url of an audio file in the Blob folder of the post, its audio media type, and its length in whole seconds.',
        },
        400,
      );
    const post = await posts.addNarration(id, {
      url,
      media_type: type,
      duration_seconds:
        (input?.['duration_seconds'] as number | undefined) ?? null,
    });
    return post ? c.json(show(post), 201) : notFound(c);
  });

  app.post('/posts/:id/narrations/:nid/transcribe', async (c) => {
    if (!narrator) return c.json({ error: NO_NARRATOR }, 503);
    const id = c.req.param('id');
    const nid = c.req.param('nid');
    const take = (await posts.get(id))?.narrations.find((n) => n.id === nid);
    if (!take) return c.json({ error: 'No such voice take.' }, 404);
    try {
      const text = await narrator.transcribe(take.url, take.media_type);
      return c.json(
        show((await posts.setTranscript(id, nid, text, 'transcribed'))!),
      );
    } catch (error) {
      await posts.setTranscript(id, nid, take.transcript, 'failed');
      return c.json({ error: (error as Error).message }, 502);
    }
  });

  // Joe corrects a transcript by hand.
  app.patch('/posts/:id/narrations/:nid', async (c) => {
    const transcript = (await body(c))?.['transcript'];
    if (typeof transcript !== 'string' || transcript.length > 20000)
      return c.json({ error: 'Give the transcript as text.' }, 400);
    const post = await posts.setTranscript(
      c.req.param('id'),
      c.req.param('nid'),
      transcript,
      'transcribed',
    );
    return post
      ? c.json(show(post))
      : c.json({ error: 'No such voice take.' }, 404);
  });

  // The polish of the transcripts. Nothing is saved: Joe accepts the result in the studio,
  // which saves the caption and the story with PATCH /posts/:id.
  app.post('/posts/:id/polish', async (c) => {
    if (!narrator) return c.json({ error: NO_NARRATOR }, 503);
    const post = await posts.get(c.req.param('id'));
    if (!post) return notFound(c);
    const transcript = post.narrations
      .map((n) => n.transcript?.trim())
      .filter(Boolean)
      .join('\n\n');
    if (!transcript)
      return c.json(
        { error: 'Record and transcribe a voice take first.' },
        409,
      );
    const cafe = post.cafe ? await posts.cafe(post.cafe.id) : null;
    try {
      const reviews = (await posts.reviews(REVIEWS + 1))
        .filter((r) => r.caption !== post.caption)
        .slice(0, REVIEWS);
      const result = await narrator.polish({
        transcript,
        reviews,
        cafe: {
          name: cafe?.name ?? post.title,
          ...(cafe?.instagram ? { instagram: cafe.instagram } : {}),
          ...(cafe?.neighbourhood ? { neighbourhood: cafe.neighbourhood } : {}),
          ...(cafe?.city ? { city: cafe.city } : {}),
        },
      });
      return c.json({
        ...result,
        edits: keepRevertible(result.edits, result.caption, result.story),
        checks: checkVoice({ ...result, source: transcript }),
      });
    } catch (error) {
      return c.json({ error: (error as Error).message }, 502);
    }
  });

  // One step of the publish: Instagram first, then the site. The studio calls it again while it
  // answers 202 (server/studio-api.ts publishStep).
  app.post('/posts/:id/publish', async (c) => {
    if (!publisher) return c.json({ error: NO_INSTAGRAM }, 503);
    const step = await publishStep(posts, publisher, c.req.param('id'));
    if (step.kind === 'working') return c.json({ state: 'instagram' }, 202);
    if (step.kind === 'refused') return c.json(step.body, step.status);
    onChange();
    return c.json(show(step.post));
  });

  // "Post later": the runner (publishDue) publishes the draft after this time. The checks of the
  // publish run now too, so a post does not fail in the night for a reason known today.
  app.put('/posts/:id/schedule', async (c) => {
    const input = await body(c);
    const at = input?.['at'];
    if (at !== null && (typeof at !== 'string' || Number.isNaN(Date.parse(at))))
      return c.json(
        { error: 'The time must be an ISO 8601 date, or null.' },
        400,
      );
    const post = await posts.get(c.req.param('id'));
    if (!post) return notFound(c);
    if (at !== null) {
      if (!publisher) return c.json({ error: NO_INSTAGRAM }, 503);
      if (post.status !== 'draft')
        return c.json({ error: 'Only a draft can be posted later.' }, 409);
      const refused = refusal(post);
      if (refused) return c.json(refused.body, refused.status);
    }
    const saved = await posts.schedule(
      post.id,
      at === null ? null : new Date(at).toISOString(),
    );
    return c.json(show(saved!));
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
