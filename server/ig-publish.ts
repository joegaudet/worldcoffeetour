// The publish to Instagram, through Composio. One call of `igStep` does one step, and the
// studio calls it again until the post is on Instagram: a video can take minutes to process,
// and a Vercel function has a time limit. Each step keeps its ids on the post, so a retry reuses
// the same container. Instagram publishes a container once at most, so a retry cannot post twice.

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
  m.media_type ?? (/\.jpe?g$/i.test(m.url) ? 'image/jpeg' : '');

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
  ) {
    super(message);
  }
}

export async function igStep(
  post: { caption: string; media: IgItem[] },
  ig: IgState,
  { call, igUserId }: { call: IgCall; igUserId: string },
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
      return { ig: { ...ig, container: idOf(data) }, waiting: true };
    }
    if (!ig.children.length) {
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
      return { ig: { ...ig, children }, waiting: true };
    }
    const states = await Promise.all(ig.children.map(status));
    if (states.includes('ERROR'))
      throw new IgError(
        'Instagram could not process an item. The next try makes the items again.',
        { ...ig, children: [] },
      );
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
  if (state !== 'FINISHED') return { ig, waiting: true };
  const media = idOf(
    await call('INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', {
      ...base,
      creation_id: ig.container,
    }),
  );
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
