// The publish to Instagram, through Composio. One call of `igStep` does one step, and the
// studio calls it again until the post is on Instagram: a video can take minutes to process,
// and a Vercel function has a time limit. Each step keeps its ids on the post, so a retry reuses
// the same container. Instagram does not say what a second publish of a container does, so only
// one step of a post runs at a time (`claimPublish` in server/posts-store.ts).

import type { IgMedia } from './ig-sync';

/** Runs one Composio tool and gives its `data`. */
export type IgCall = (
  tool: string,
  args: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

/** What the post keeps of its Instagram publish. */
export interface IgState {
  /** The containers of the carousel items, in order. */
  children: string[];
  /** The container to publish: the carousel, the photo or the Reel. */
  container: string | null;
  /** The Instagram media, after the publish. */
  media: string | null;
  permalink: string | null;
  /** What the containers were made from (`version` of the post): an edit makes them old. */
  made?: string | null;
  /** The time of the publish (Instagram's), for the sync ledger. */
  timestamp?: string;
}

export interface IgItem {
  url: string;
  media_type: string | null;
}

export const NO_IG =
  'Instagram takes JPEG photos and MP4 or MOV clips, and this post has none.';

/** The media type of an item. A photo from before the capture has none: its name says. */
const typeOf = (m: IgItem) =>
  m.media_type ??
  // A signed address has a query after the name.
  (/^[^?#]+\.jpe?g(?:[?#]|$)/i.test(m.url) ? 'image/jpeg' : '');

/** Instagram takes JPEG photos and MP4 or MOV clips. */
export const igTakes = (m: IgItem) =>
  ['image/jpeg', 'video/mp4', 'video/quicktime'].includes(typeOf(m));

/** The items that Instagram takes, in order, 10 at most. */
export const eligible = (items: IgItem[]) => items.filter(igTakes).slice(0, 10);

const isVideo = (m: IgItem) => typeOf(m).startsWith('video/');

/** The id in a Composio answer: Instagram gives `id`; some tools rename it. */
const idOf = (data: Record<string, unknown>) => {
  const id = data['id'] ?? data['creation_id'] ?? data['ig_media_id'];
  if (typeof id !== 'string' && typeof id !== 'number')
    throw new Error(
      `Instagram gave no id: ${JSON.stringify(data).slice(0, 200)}`,
    );
  return String(id);
};

/** An error that also carries the state to save: the step changed it before it failed. */
export class IgError extends Error {
  constructor(
    message: string,
    readonly ig: IgState,
    /** The answer of the publish was lost: Instagram can still be at work on it. */
    readonly unsure = false,
  ) {
    super(message);
  }
}

export async function igStep(
  post: { caption: string; media: IgItem[]; version?: string },
  ig: IgState,
  { call, igUserId }: { call: IgCall; igUserId: string },
  /** Asked just before the publish, which nobody can undo: is the post still to go out? */
  wanted: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<{ ig: IgState; waiting?: boolean }> {
  if (ig.media) return { ig };
  const items = eligible(post.media);
  if (!items.length) throw new IgError(NO_IG, ig);
  const status = async (id: string) => {
    const data = await call('INSTAGRAM_GET_POST_STATUS', { creation_id: id });
    const state = data['status_code'] ?? data['status'];
    return typeof state === 'string' ? state : '';
  };
  const base = { ig_user_id: igUserId };
  const made = post.version ?? null;
  const isOld = (ig.made ?? null) !== made;
  /** The media with this caption, the newest first: a container does not give its media. */
  const findPosted = async (caption: string) => {
    const { data } = await call('INSTAGRAM_GET_IG_USER_MEDIA', {
      ...base,
      limit: 25,
      fields: 'id,caption,permalink,timestamp',
    });
    const words = (s = '') => s.replace(/\s+/g, ' ').trim();
    const found = (Array.isArray(data) ? (data as IgMedia[]) : []).find(
      (m) => words(m.caption) === words(caption),
    );
    if (!found)
      throw new IgError(
        'This post is on Instagram, but none of the last 25 posts there has this caption. Put the caption back as it is on Instagram, then try again.',
        ig,
      );
    return {
      media: found.id,
      permalink: found.permalink ?? null,
      timestamp: found.timestamp,
    };
  };

  if (!ig.container) {
    if (items.length === 1) {
      const [m] = items as [IgItem];
      // The tool asks for the hashtags encoded (# as %23) in this one field.
      const caption = post.caption.replace(/#/g, '%23');
      const data = await call(
        'INSTAGRAM_POST_IG_USER_MEDIA',
        isVideo(m)
          ? {
              ...base,
              media_type: 'REELS',
              video_url: m.url,
              caption,
              share_to_feed: true,
            }
          : { ...base, image_url: m.url, caption },
      );
      return { ig: { ...ig, made, container: idOf(data) }, waiting: true };
    }
    if (!ig.children.length || isOld) {
      const children: string[] = [];
      for (const m of items)
        children.push(
          idOf(
            await call(
              'INSTAGRAM_POST_IG_USER_MEDIA',
              isVideo(m)
                ? {
                    ...base,
                    media_type: 'VIDEO',
                    video_url: m.url,
                    is_carousel_item: true,
                  }
                : { ...base, image_url: m.url, is_carousel_item: true },
            ),
          ),
        );
      return { ig: { ...ig, made, children }, waiting: true };
    }
    const states = await Promise.all(ig.children.map(status));
    if (states.includes('ERROR'))
      throw new IgError(
        'Instagram could not process an item. The next try makes the items again.',
        { ...ig, children: [] },
      );
    // A container expires after 24 hours: the next step makes the items again.
    if (states.includes('EXPIRED'))
      return { ig: { ...ig, children: [] }, waiting: true };
    if (states.some((s) => s !== 'FINISHED')) return { ig, waiting: true };
    const data = await call('INSTAGRAM_CREATE_CAROUSEL_CONTAINER', {
      ...base,
      caption: post.caption,
      children: ig.children,
    });
    return { ig: { ...ig, container: idOf(data) }, waiting: true };
  }

  const state = await status(ig.container);
  if (state === 'ERROR')
    throw new IgError(
      'Instagram could not process the post. The next try makes it again.',
      { ...ig, children: [], container: null },
    );
  // An earlier publish worked, but its answer was lost: the post is there, so do not post again.
  if (state === 'PUBLISHED')
    return { ig: { ...ig, ...(await findPosted(post.caption)) } };
  // A state that is not known can be a post that is there: keep its container.
  if (
    state === 'EXPIRED' ||
    (isOld && ['FINISHED', 'IN_PROGRESS'].includes(state))
  )
    return { ig: { ...ig, children: [], container: null }, waiting: true };
  if (state !== 'FINISHED' || !(await wanted())) return { ig, waiting: true };
  const media = await call('INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', {
    ...base,
    creation_id: ig.container,
  })
    .then(idOf)
    .catch((error: Error) => {
      throw new IgError(
        `${error.message} The post can be on Instagram all the same. Wait 10 minutes, then try again.`,
        ig,
        true,
      );
    });
  const info = await call('INSTAGRAM_GET_IG_MEDIA', {
    ig_media_id: media,
    fields: 'id,permalink,timestamp',
  }).catch((): Record<string, unknown> => ({}));
  return {
    ig: {
      ...ig,
      media,
      permalink:
        typeof info['permalink'] === 'string' ? info['permalink'] : null,
      ...(typeof info['timestamp'] === 'string'
        ? { timestamp: info['timestamp'] }
        : {}),
    },
  };
}

/**
 * The time limit of one call. The longest step makes 10 items, one after the other: it must end
 * before the claim of the post does (PUBLISH_CLAIM in server/posts-store.ts).
 */
export const CALL_LIMIT_MS = 45_000;

/** Composio's execute endpoint, as the sync uses it (server/ig-sync.ts). */
export function composioCall({
  apiKey,
  userId,
  accountId,
  http = globalThis.fetch,
}: {
  apiKey: string;
  userId: string;
  accountId: string;
  http?: (url: string, init?: RequestInit) => Promise<Response>;
}): IgCall {
  return async (tool, args) => {
    const res = await http(
      `https://backend.composio.dev/api/v3.1/tools/execute/${tool}`,
      {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          connected_account_id: accountId,
          arguments: args,
        }),
        signal: AbortSignal.timeout(CALL_LIMIT_MS),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      successful?: boolean;
      error?: string | { message?: string } | null;
      data?: Record<string, unknown>;
    } | null;
    if (!res.ok || !body?.successful) {
      const error = body?.error;
      throw new Error(
        `Composio ${tool} answered ${res.status}: ${
          typeof error === 'string' ? error : (error?.message ?? 'no message')
        }`,
      );
    }
    return body.data ?? {};
  };
}
