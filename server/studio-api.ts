// The JSON API of the studio app. The mount in app.ts puts the studio sign-in in front of it, and
// the sign-in sets the principal. Each route checks the principal with the studio policy
// (server/studio-policy.ts). It checks each body with the JSON Schemas of app/schema, which the
// studio forms also use.
import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import { Validator } from '@cfworker/json-schema';
import { authorize, deniedBody, type Authz } from '@benchdog-ts/authz';
import { isRole, postResource, studioAuthz } from './studio-policy';
import {
  hashPassword,
  LastOwner,
  memoryUsers,
  MIN_PASSWORD,
  UsernameTaken,
  type UsersStore,
} from './users-store';
import postSchema from '../app/schema/post.json';
import cafeSchema from '../app/schema/cafe.json';
import { noFiles, readableUrl, type PhotoFiles } from './blob-files';
import { memoryStore, type CommunityStore } from './community-store';
import { NO_INSTAGRAM, type IgLedger, type SyncResult } from './ig-sync';
import { IgError, igStep, type IgCall } from './ig-publish';
import type { Narrator } from './narrate';
import type { Interviewer } from './interviewer';
import {
  checkAsk,
  checkVoice,
  keepRevertible,
  markSources,
  type Check,
} from './voice-checks';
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
  draft: ['published', 'archived'],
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

const NO_NARRATOR = 'Dictation is off on this server.';
const NO_INTERVIEWER = 'The Ask phase is not set up on this server.';
/** How many published reviews the polish reads for Joe's voice. */
const REVIEWS = 6;

/** A user name: lower-case letters, digits, dot, dash and underscore. */
const USERNAME = /^[a-z0-9][a-z0-9._-]{1,31}$/;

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

/** What Instagram gets of the post: a change makes the kept containers old. */
const versionOf = ({ caption, photos }: PostDetail) =>
  createHash('sha256')
    .update(JSON.stringify([caption, photos.map((p) => p.url)]))
    .digest('hex');

type Step =
  | { kind: 'working' }
  | { kind: 'done'; post: PostDetail }
  | {
      kind: 'refused';
      status: 404 | 409 | 422 | 502;
      body: { error: string };
      /** The publish can still be at work: the claim stays until it ends by itself. */
      unsure?: boolean;
    };

/**
 * The post, with its Instagram media from the sync ledger when it has none of its own: a post
 * that came from Instagram must not go there again.
 */
async function withPosted(
  posts: PostsStore,
  { ledger }: Publisher,
  post: PostDetail,
): Promise<PostDetail> {
  if (post.instagram.media) return post;
  const posted = await ledger.posted(post.id);
  return posted
    ? ((await posts.setInstagram(post.id, { ...post.instagram, ...posted })) ??
        post)
    : post;
}

/**
 * One step of the publish, with the post claimed: a second publish at the same time waits, as
 * for a slow Instagram.
 */
export async function publishStep(
  posts: PostsStore,
  publisher: Publisher,
  id: string,
  files?: PhotoFiles,
  /** Asked just before the publish to Instagram. */
  wanted?: () => Promise<boolean>,
): Promise<Step> {
  if (!(await posts.claimPublish(id)))
    return (await posts.get(id)) ? { kind: 'working' } : NO_POST;
  let unsure = false;
  try {
    const step = await claimedStep(posts, publisher, id, files, wanted);
    unsure = step.kind === 'refused' && step.unsure === true;
    return step;
  } finally {
    // The claim also ends by itself, so a failure here must not hide what the step did.
    if (!unsure) await posts.releasePublish(id).catch(() => {});
  }
}

const NO_POST: Step = {
  kind: 'refused',
  status: 404,
  body: { error: 'No such post.' },
};

/**
 * Instagram first, then the site. The site blockers and the voice
 * checks come before any Instagram call, so a post cannot be on Instagram and stuck as a draft
 * here. The studio button and the runner of "Post later" both use it.
 */
async function claimedStep(
  posts: PostsStore,
  publisher: Publisher,
  id: string,
  files?: PhotoFiles,
  wanted: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<Step> {
  const found = await posts.get(id);
  if (!found) return NO_POST;
  const post = await withPosted(posts, publisher, found);
  const refused = refusal(post);
  if (refused) return { kind: 'refused', ...refused };
  let ig = post.instagram;
  if (!ig.media) {
    try {
      // Instagram reads each file itself: a bucket file needs a signed read.
      const media = await Promise.all(
        post.photos.map(async (m) => ({
          ...m,
          url: await readableUrl(files, m.url),
        })),
      );
      const version = versionOf(post);
      const step = await igStep(
        { caption: post.caption, media, version },
        ig,
        publisher,
        // Joe can archive or edit the post while Instagram works.
        async () => {
          const last = await posts.get(post.id);
          return (
            last !== null &&
            last.status !== 'archived' &&
            versionOf(last) === version &&
            (await wanted())
          );
        },
      );
      ig = step.ig;
    } catch (error) {
      const unsure = error instanceof IgError && error.unsure;
      // Nothing changed when it is unsure, and a failed write here would give the claim back.
      if (error instanceof IgError && !unsure)
        await posts.setInstagram(post.id, error.ig);
      return {
        kind: 'refused',
        status: 502,
        body: { error: (error as Error).message },
        unsure,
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
  // Read again: an archive during the publish stays.
  const last = await posts.get(post.id);
  const done =
    last?.status === 'draft'
      ? await posts.setStatus(post.id, 'published')
      : last;
  return done ? { kind: 'done', post: done } : NO_POST;
}

/**
 * The runner of "Post later" (/api/cron/publish, every 15 minutes): it publishes each draft whose
 * time has come. Instagram takes a while for a container, so it repeats the step with a pause,
 * within `budgetMs`. A post that is still at work waits for the next run, which resumes from the
 * Instagram state that the step saved.
 */
export async function publishDue(
  {
    posts,
    publisher,
    files,
  }: { posts: PostsStore; publisher: Publisher; files?: PhotoFiles },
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
    // Joe can take the time off, or archive the post, while Instagram works.
    const isDue = async () => (await posts.due(now)).includes(id);
    while (await isDue()) {
      const step = await publishStep(posts, publisher, id, files, isDue);
      if (step.kind === 'working' && Date.now() < end) {
        await pause(5000);
        continue;
      }
      if (step.kind === 'done') result.published.push(id);
      else if (step.kind === 'refused') {
        await posts.setPublishError(id, step.body.error);
        result.failed.push(id);
      } else result.waiting.push(id);
      break;
    }
  }
  return result;
}

/** What `polishDraft` works from, besides the post. */
export interface PolishOptions {
  /** The words to polish (the Talk phase box). Without them, the transcripts of the takes. */
  transcript?: string;
  /** What Joe wants changed, in the Direct phase. */
  direction?: string;
  /** The version that the direction changes. */
  previous?: { caption: string; story: string };
  /** The likes to use, by id: the studio can drop a like. Default: all the recorded likes. */
  likeIds?: string[];
  /** The chips of the questions of the Interviewer, for the check of the Ask phase. */
  offered?: string[];
}

/**
 * The polish of a draft: the words, the cafe record and Joe's published reviews go to the
 * narrator, then the voice checks run on the result. The polish route and the `suggest_copy`
 * tool of the Interviewer (server/interviewer.ts) use it. Nothing is saved.
 */
export async function polishDraft(
  { posts, narrator }: { posts: PostsStore; narrator: Narrator },
  post: PostDetail,
  {
    transcript: given,
    direction,
    previous,
    likeIds,
    offered = [],
  }: PolishOptions = {},
) {
  const transcript = given?.trim()
    ? given.trim()
    : post.narrations
        .map((n) => n.transcript?.trim())
        .filter(Boolean)
        .join('\n\n');
  if (!transcript)
    return {
      status: 409 as const,
      body: { error: 'Record and transcribe a voice take first.' },
    };
  const cafe = post.cafe ? await posts.cafe(post.cafe.id) : null;
  // Only a recorded like is Joe's word; the studio can only take likes away.
  const likes = (post.interview?.likes ?? []).filter(
    (l) => !likeIds || likeIds.includes(l.id),
  );
  try {
    const reviews = (await posts.reviews(REVIEWS + 1))
      .filter((r) => r.caption !== post.caption)
      .slice(0, REVIEWS);
    const input = {
      transcript,
      reviews,
      ...(direction?.trim() ? { direction: direction.trim() } : {}),
      ...(previous ? { previous } : {}),
      ...(likes.length ? { likes } : {}),
      cafe: {
        name: cafe?.name ?? post.title,
        ...(cafe?.instagram ? { instagram: cafe.instagram } : {}),
        ...(cafe?.neighbourhood ? { neighbourhood: cafe.neighbourhood } : {}),
        ...(cafe?.city ? { city: cafe.city } : {}),
      },
    };
    // A small model can give back the shape with no words in it: ask once more.
    const empty = (r: { caption: string; story: string }) =>
      !r.caption.trim() && !r.story.trim();
    let result = await narrator.polish(input);
    if (empty(result)) result = await narrator.polish(input);
    if (empty(result))
      return {
        status: 502 as const,
        body: {
          error:
            'The model gave back no caption and no story. Try again, or say a little more.',
        },
      };
    const edits = markSources(result.edits, likes);
    const asked =
      likes.length || offered.length || edits.some((e) => e.source === 'ask');
    return {
      status: 200 as const,
      body: {
        ...result,
        edits: keepRevertible(edits, result.caption, result.story),
        checks: [
          ...checkVoice({
            ...result,
            source: [transcript, ...likes.map((l) => l.text)].join('\n'),
          }),
          ...(asked
            ? [checkAsk({ ...result, transcript, likes, offered, edits })]
            : []),
        ],
      },
    };
  } catch (error) {
    return { status: 502 as const, body: { error: (error as Error).message } };
  }
}

export function createStudioApi({
  authz = studioAuthz(),
  users = memoryUsers(),
  posts,
  files = noFiles,
  instagram,
  comments = memoryStore(),
  narrator,
  interviewer,
  publisher,
  onChange = () => {},
}: {
  /** The checks of the studio policy. */
  authz?: Authz;
  /** The studio users, for the Users page of the owner. */
  users?: UsersStore;
  /** The comments of the readers, and their cafe suggestions. */
  comments?: CommunityStore;
  /** Runs the Instagram sync. Undefined: not set up. */
  instagram?: () => Promise<SyncResult>;
  /** Speech to text and the polish (server/narrate.ts). Undefined: not set up. */
  narrator?: Narrator | undefined;
  /** The Interviewer of the Ask phase (server/interviewer.ts). Undefined: not set up. */
  interviewer?: Pick<Interviewer, 'open' | 'offered'> | undefined;
  /** The publish to Instagram (server/ig-publish.ts). Undefined: not set up. */
  publisher?: { call: IgCall; igUserId: string; ledger: IgLedger } | undefined;
  posts: PostsStore;
  /** The Blob store of the photos. */
  files?: PhotoFiles;
  /** Called after each write: the reader's tour must load again. */
  onChange?: () => void;
}) {
  const app = new Hono();

  const deny = (c: Context, outcome: Parameters<typeof deniedBody>[0]) =>
    c.json(deniedBody(outcome), outcome.status);
  /** Checks `action` on a kind: 403 when the role does not allow it. */
  const allow =
    (action: string, kind: string): MiddlewareHandler =>
    async (c, next) => {
      const outcome = await authorize(authz, c.var.principal, action, {
        kind,
        attributes: {},
      });
      if (outcome.status !== 200) return deny(c, outcome);
      await next();
    };
  /**
   * Checks `action` on the post of `:id`, with its author, status and source (the rule
   * editor-own-post). With no such post, it answers 404 and the handler does not run.
   */
  const allowPost =
    (
      action:
        | 'update'
        | 'publish'
        | 'delete'
        | ((c: Context) => Promise<'update' | 'publish'>),
    ): MiddlewareHandler =>
    async (c, next) => {
      // shortcut: the handler loads the post again; pass it on when a request needs fewer queries.
      const post = await posts.get(c.req.param('id') ?? '');
      if (!post) return notFound(c);
      const outcome = await authorize(
        authz,
        c.var.principal,
        typeof action === 'function' ? await action(c) : action,
        postResource(post),
      );
      if (outcome.status !== 200) return deny(c, outcome);
      await next();
    };
  /** A post with what it needs, and what the principal can do with it (for the buttons). */
  const show = async (c: Context, post: PostDetail) => {
    const [update, publish, remove] = await authz.canMany(c.var.principal, [
      { action: 'update', resource: postResource(post) },
      { action: 'publish', resource: postResource(post) },
      { action: 'delete', resource: postResource(post) },
    ]);
    return {
      post: {
        ...post,
        needs: needsOfDetail(post),
        can: {
          update: update!.allow,
          publish: publish!.allow,
          delete: remove!.allow,
        },
      },
    };
  };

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

  // The calendar of the studio: the visits and the "Post later" days of a range of dates.
  app.get('/calendar', allow('read', 'post'), async (c) => {
    const [from, to] = [c.req.query('from'), c.req.query('to')];
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!from || !to || !day.test(from) || !day.test(to) || from > to)
      return c.json(
        { error: 'Give the range as from=YYYY-MM-DD and to=YYYY-MM-DD.' },
        400,
      );
    return c.json({ entries: await posts.calendar(from, to) });
  });

  // Deletes a draft or an archived post, with its photos and voice takes in the store. A published
  // post is on the globe and on Instagram: unpublish it first.
  app.delete('/posts/:id', allowPost('delete'), async (c) => {
    const post = (await posts.get(c.req.param('id')))!;
    if (post.status === 'published')
      return c.json({ error: 'Unpublish the post before you delete it.' }, 409);
    // Only the files of the store: Blob, or the bucket under SITE_URL/photos.
    const urls = [...post.photos, ...post.narrations]
      .map((m) => m.url)
      .filter((url) => files.base !== '' && url.startsWith(`${files.base}/`));
    await posts.remove(post.id);
    // The rows are gone: a file that Blob does not delete now is only space, not a broken post.
    await Promise.allSettled(urls.map((url) => files.remove(url)));
    onChange();
    return c.json({ deleted: post.id });
  });

  // The picker asks for 25; the cafes list asks for all, 1000 at most.
  app.get('/cafes', allow('read', 'cafe'), async (c) => {
    const limit = Math.min(Number(c.req.query('limit')) || 25, 1000);
    return c.json({ cafes: await posts.cafes(c.req.query('q'), limit) });
  });
  app.get('/cafes/:id', allow('read', 'cafe'), async (c) => {
    const cafe = await posts.cafe(c.req.param('id'));
    return cafe ? c.json({ cafe }) : c.json({ error: 'No such cafe.' }, 404);
  });
  app.post('/cafes', allow('create', 'cafe'), (c) => saveCafe(c, null));
  // The form sends all the fields: a field that it leaves out is cleared.
  app.put('/cafes/:id', allow('update', 'cafe'), (c) =>
    saveCafe(c, c.req.param('id')),
  );

  /** True for one file name in the folder of the post: no `..`, no other folder. */
  const inPostFolder = (id: string, pathname: unknown): pathname is string =>
    typeof pathname === 'string' &&
    pathname.startsWith(`posts/${id}/`) &&
    /^[A-Za-z0-9][\w-]*(\.[\w-]+)*$/.test(
      pathname.slice(`posts/${id}/`.length),
    );

  // The upload of a photo: @vercel/blob/client asks for a token for one file in the folder of
  // the post. Blob checks the type and the size (server/blob-files.ts).
  app.post('/posts/:id/photos/token', allowPost('update'), async (c) => {
    const id = c.req.param('id');
    const event = await body(c);
    const payload = event?.['payload'] as
      { pathname?: unknown; clientPayload?: unknown } | undefined;
    const pathname = payload?.pathname;
    if (
      event?.['type'] !== 'blob.generate-client-token' ||
      !inPostFolder(id, pathname)
    )
      return c.json({ error: `Upload one file to posts/${id}/<name>.` }, 400);
    if (!(await posts.get(id))) return notFound(c);
    return c.json({
      clientToken: await files.token(pathname, kindOf(payload?.clientPayload)),
    });
  });

  // The upload to a bucket (server/bucket-files.ts): a signed form for one file in the folder of
  // the post. The policy of the form makes the bucket check the type and the size. With Blob,
  // 409 tells the browser to use the Blob client (studio/upload.ts).
  app.post('/posts/:id/photos/upload', allowPost('update'), async (c) => {
    const id = c.req.param('id');
    if (!files.upload)
      return c.json({ error: 'This store takes Blob client uploads.' }, 409);
    const input = await body(c);
    const pathname = input?.['pathname'];
    const kind = input?.['kind'];
    const type = typeof input?.['type'] === 'string' ? input['type'] : '';
    if (
      !inPostFolder(id, pathname) ||
      typeof kind !== 'string' ||
      !(kind in UPLOAD_RULES) ||
      !UPLOAD_RULES[kind as UploadKind].types.includes(type)
    )
      return c.json(
        {
          error: `Upload one file to posts/${id}/<name>, with a media type of its kind.`,
        },
        400,
      );
    if (!(await posts.get(id))) return notFound(c);
    return c.json(await files.upload(pathname, kind as UploadKind, type));
  });

  app.post('/posts/:id/photos', allowPost('update'), async (c) => {
    const id = c.req.param('id');
    const input = await body(c);
    const url = typeof input?.['url'] === 'string' ? input['url'] : '';
    const caption = captionOf(input?.['caption']);
    const inFolder = (u: string) =>
      files.base !== '' &&
      u.startsWith(`${files.base}/posts/${id}/`) &&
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
    return c.json(await show(c, post), 201);
  });

  app.patch('/posts/:id/photos', allowPost('update'), async (c) => {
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
    return c.json(await show(c, updated));
  });

  app.patch('/posts/:id/photos/:photoId', allowPost('update'), async (c) => {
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
    return c.json(await show(c, post));
  });

  app.delete('/posts/:id/photos/:photoId', allowPost('update'), async (c) => {
    const removed = await posts.removePhoto(
      c.req.param('id'),
      c.req.param('photoId'),
    );
    if (!removed) return c.json({ error: 'No such photo.' }, 404);
    onChange();
    // Only a file of the studio store is deleted. A failed delete leaves a file with no photo,
    // which is better than a photo with no file.
    if (files.base && removed.url.startsWith(`${files.base}/`))
      await files.remove(removed.url).catch((error: unknown) => {
        console.error('The Blob delete failed', removed.url, error);
      });
    return c.json(await show(c, removed.post));
  });

  // The moderation of the readers' comments (studio/comments-page.gts).
  app.get('/comments', allow('read', 'comment'), async (c) => {
    const [pending, approved, suggestions] = await Promise.all([
      comments.pendingComments(),
      comments.newestApprovedComments(100),
      comments.newestSuggestions(100),
    ]);
    return c.json({ pending, approved, suggestions });
  });

  // The badge of the sidebar.
  app.get('/comments/count', allow('read', 'comment'), async (c) =>
    c.json({ pending: (await comments.pendingComments()).length }),
  );

  app.patch('/comments/:id', allow('update', 'comment'), async (c) => {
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
  app.post('/posts/:id/narrations', allowPost('update'), async (c) => {
    const id = c.req.param('id');
    const input = await body(c);
    const url = typeof input?.['url'] === 'string' ? input['url'] : '';
    const type =
      typeof input?.['media_type'] === 'string'
        ? baseType(input['media_type'])
        : '';
    if (
      !files.base ||
      !url.startsWith(`${files.base}/posts/${id}/`) ||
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
    return post ? c.json(await show(c, post), 201) : notFound(c);
  });

  app.post(
    '/posts/:id/narrations/:nid/transcribe',
    allowPost('update'),
    async (c) => {
      if (!narrator) return c.json({ error: NO_NARRATOR }, 503);
      const id = c.req.param('id');
      const nid = c.req.param('nid');
      const take = (await posts.get(id))?.narrations.find((n) => n.id === nid);
      if (!take) return c.json({ error: 'No such voice take.' }, 404);
      try {
        // The transcription reads the file itself: a bucket file needs a signed read.
        const text = await narrator.transcribe(
          await readableUrl(files, take.url),
          take.media_type,
        );
        return c.json(
          await show(
            c,
            (await posts.setTranscript(id, nid, text, 'transcribed'))!,
          ),
        );
      } catch (error) {
        await posts.setTranscript(id, nid, take.transcript, 'failed');
        return c.json({ error: (error as Error).message }, 502);
      }
    },
  );

  // A spoken direction of the Direct phase: the text only. It is not a take, so its audio goes.
  app.post('/posts/:id/direction', allowPost('update'), async (c) => {
    if (!narrator) return c.json({ error: NO_NARRATOR }, 503);
    const id = c.req.param('id');
    const input = await body(c);
    const url = typeof input?.['url'] === 'string' ? input['url'] : '';
    const type =
      typeof input?.['media_type'] === 'string'
        ? baseType(input['media_type'])
        : '';
    if (
      !files.base ||
      // Only a direction file: this route deletes the file that it is given.
      !url.startsWith(`${files.base}/posts/${id}/direction-`) ||
      url.includes('..') ||
      !AUDIO_TYPES.includes(type)
    )
      return c.json(
        {
          error:
            'Give the url of an audio file in the folder of the post, and its audio media type.',
        },
        400,
      );
    try {
      const text = await narrator.transcribe(
        await readableUrl(files, url),
        type,
      );
      return c.json({ text });
    } catch (error) {
      return c.json({ error: (error as Error).message }, 502);
    } finally {
      await files.remove(url).catch((error: unknown) => {
        console.error('The file delete failed', url, error);
      });
    }
  });

  // Joe corrects a transcript by hand.
  app.patch('/posts/:id/narrations/:nid', allowPost('update'), async (c) => {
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
      ? c.json(await show(c, post))
      : c.json({ error: 'No such voice take.' }, 404);
  });

  // The polish of the transcripts. Nothing is saved: Joe accepts the result in the studio,
  // which saves the caption and the story with PATCH /posts/:id.
  // The body may give the words (the Talk phase box), and a direction with the version that it
  // changes (the Direct phase). Without words, the transcripts of the takes.
  app.post('/posts/:id/polish', allowPost('update'), async (c) => {
    if (!narrator) return c.json({ error: NO_NARRATOR }, 503);
    const post = await posts.get(c.req.param('id'));
    if (!post) return notFound(c);
    const input = (await body(c)) ?? {};
    const given = input['transcript'];
    const direction = input['direction'];
    const previous = input['previous'] as
      { caption?: unknown; story?: unknown } | undefined;
    const interview = input['interview'] as { likes?: unknown } | undefined;
    const likes = interview?.likes;
    if (
      interview !== undefined &&
      (!Array.isArray(likes) ||
        !likes.every(
          (l) => typeof (l as { id?: unknown } | null)?.id === 'string',
        ))
    )
      return c.json(
        { error: 'Give the interview as a list of likes, each with its id.' },
        400,
      );
    if (
      (given !== undefined &&
        (typeof given !== 'string' || given.length > 20000)) ||
      (direction !== undefined &&
        (typeof direction !== 'string' || direction.length > 1000)) ||
      (previous !== undefined &&
        (typeof previous?.caption !== 'string' ||
          typeof previous.story !== 'string' ||
          previous.caption.length + previous.story.length > 20000))
    )
      return c.json(
        {
          error:
            'Give the words and the direction as text, and the previous version as a caption and a story.',
        },
        400,
      );
    const polished = await polishDraft({ posts, narrator }, post, {
      ...(typeof given === 'string' ? { transcript: given } : {}),
      ...(typeof direction === 'string' ? { direction } : {}),
      ...(previous
        ? {
            previous: {
              caption: previous.caption as string,
              story: previous.story as string,
            },
          }
        : {}),
      ...(Array.isArray(likes)
        ? { likeIds: likes.map((l) => (l as { id: string }).id) }
        : {}),
      offered: interviewer ? await interviewer.offered(post.id) : [],
    });
    return c.json(polished.body, polished.status);
  });

  // The Ask phase: the Foreman session of the draft and a token for it (SERVER-NOTES.md of the
  // plan). The Foreman routes are at FOREMAN_BASE (server/app.ts).
  app.post('/posts/:id/interview', allowPost('update'), async (c) => {
    if (!interviewer) return c.json({ error: NO_INTERVIEWER }, 503);
    const id = c.req.param('id');
    const opened = await interviewer.open(id, c.var.principal.id);
    const interview = (await posts.get(id))?.interview ?? {
      likes: [],
      asked: 0,
    };
    return c.json({ ...opened, interview });
  });

  // One step of the publish: Instagram first, then the site. The studio calls it again while it
  // answers 202 (server/studio-api.ts publishStep).
  app.post('/posts/:id/publish', allowPost('publish'), async (c) => {
    if (!publisher) return c.json({ error: NO_INSTAGRAM }, 503);
    const step = await publishStep(posts, publisher, c.req.param('id'), files);
    if (step.kind === 'working') return c.json({ state: 'instagram' }, 202);
    if (step.kind === 'refused') return c.json(step.body, step.status);
    onChange();
    return c.json(await show(c, step.post));
  });

  // "Post later": the runner (publishDue) publishes the draft after this time. The checks of the
  // publish run now too, so a post does not fail in the night for a reason known today.
  app.put('/posts/:id/schedule', allowPost('publish'), async (c) => {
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
      const refused = refusal(await withPosted(posts, publisher, post));
      if (refused) return c.json(refused.body, refused.status);
    }
    const saved = await posts.schedule(
      post.id,
      at === null ? null : new Date(at).toISOString(),
    );
    return c.json(await show(c, saved!));
  });

  // The "Check Instagram" button of the studio: the same sync as the daily cron.
  app.post('/instagram/sync', allow('sync', 'instagram'), async (c) => {
    if (!instagram) return c.json({ error: NO_INSTAGRAM }, 503);
    try {
      const result = await instagram();
      if (result.added.length) onChange();
      return c.json(result);
    } catch (error) {
      return c.json({ error: (error as Error).message }, 502);
    }
  });

  app.put('/posts/:id/cafe', allowPost('update'), async (c) => {
    const cafeId = (await body(c))?.['cafe_id'];
    if (cafeId !== null && typeof cafeId !== 'string')
      return c.json({ error: 'Give cafe_id: a cafe id, or null.' }, 400);
    if (cafeId !== null && !(await posts.cafe(cafeId)))
      return c.json({ error: 'No such cafe.' }, 400);
    const post = await posts.setCafe(c.req.param('id'), cafeId);
    if (!post) return notFound(c);
    onChange();
    return c.json(await show(c, post));
  });

  app.get('/posts', allow('read', 'post'), async (c) => {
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

  app.get('/posts/:id', allow('read', 'post'), async (c) => {
    const post = await posts.get(c.req.param('id'));
    return post ? c.json(await show(c, post)) : notFound(c);
  });

  // A new draft. The review skill sends one with its cafe (Bearer token).
  app.post('/posts', allow('create', 'post'), async (c) => {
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
        // The bearer token has no user: it is the review skill.
        c.var.user
          ? { createdBy: c.var.user.id, source: 'studio' }
          : { createdBy: null, source: 'skill' },
      );
      onChange();
      return c.json(await show(c, post), 201);
    } catch (error) {
      if (error instanceof SlugTaken) return slugTaken(c, error);
      throw error;
    }
  });

  app.patch('/posts/:id', allowPost('update'), async (c) => {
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
      return c.json(await show(c, updated));
    } catch (error) {
      if (error instanceof SlugTaken) return slugTaken(c, error);
      throw error;
    }
  });

  app.post(
    '/posts/:id/status',
    // A publish is the publish permission; the other changes are update. Hono keeps the body,
    // so the handler reads it again.
    allowPost(async (c) =>
      (await body(c))?.['to'] === 'published' ? 'publish' : 'update',
    ),
    async (c) => {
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
      return c.json(await show(c, updated));
    },
  );

  // The users of the studio and their roles: the owner only (studio/users-page.gts).
  app.get('/users', allow('read', 'user'), async (c) =>
    c.json({ users: await users.all() }),
  );

  app.post('/users', allow('create', 'user'), async (c) => {
    const input = await body(c);
    const username =
      typeof input?.['username'] === 'string'
        ? input['username'].trim().toLowerCase()
        : '';
    const name =
      typeof input?.['name'] === 'string' && input['name'].trim()
        ? input['name'].trim().slice(0, 80)
        : null;
    const password = input?.['password'];
    const role = input?.['role'];
    if (
      !USERNAME.test(username) ||
      !isRole(role) ||
      typeof password !== 'string' ||
      password.length < MIN_PASSWORD
    )
      return c.json(
        {
          error: `Give a user name (2 to 32 letters, digits, dots, dashes or underscores), a role (owner, editor or moderator) and a password of ${MIN_PASSWORD} characters or more.`,
        },
        400,
      );
    try {
      const user = await users.add({
        username,
        name,
        role,
        passwordHash: await hashPassword(password),
      });
      return c.json({ user }, 201);
    } catch (error) {
      if (error instanceof UsernameTaken)
        return c.json({ error: error.message }, 409);
      throw error;
    }
  });

  app.patch('/users/:id', allow('update', 'user'), async (c) => {
    const id = c.req.param('id');
    const role = (await body(c))?.['role'];
    if (!isRole(role))
      return c.json(
        { error: 'The role must be owner, editor or moderator.' },
        400,
      );
    try {
      const user = await users.setRole(id, role);
      return user ? c.json({ user }) : c.json({ error: 'No such user.' }, 404);
    } catch (error) {
      if (error instanceof LastOwner)
        return c.json({ error: error.message }, 409);
      throw error;
    }
  });

  // The posts of the removed user go to the owner who removes the user, so the rule
  // editor-own-post does not make them free for each editor.
  app.delete('/users/:id', allow('delete', 'user'), async (c) => {
    const id = c.req.param('id');
    const heir = c.var.user;
    if (!heir || heir.id === id)
      return c.json({ error: 'Another owner must remove this user.' }, 409);
    if (!(await users.get(id))) return c.json({ error: 'No such user.' }, 404);
    await posts.reassign(id, heir.id);
    try {
      return (await users.remove(id))
        ? c.json({ ok: true })
        : c.json({ error: 'No such user.' }, 404);
    } catch (error) {
      if (error instanceof LastOwner)
        return c.json({ error: error.message }, 409);
      throw error;
    }
  });

  return app;
}
