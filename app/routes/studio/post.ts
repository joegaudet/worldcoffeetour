import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type {
  CafeDetail,
  CafeSummary,
  PostFields,
  PostStatus,
} from '../../../server/posts-store';
import type { PostResult, StudioPostDetail } from '../../../studio/types';
import type { DirectAnswer } from '../../../studio/capture-page';

export type Answer = {
  post?: StudioPostDetail;
  error?: string;
  errors?: { path: string; message: string }[];
  needs?: string[];
};

/** The words of a refused write: the error, and the fields or the needs that it names. */
export function resultOf({
  status,
  data,
}: {
  status: number;
  data: Answer | null;
}): PostResult {
  if (status >= 200 && status < 300 && data?.post)
    return { ok: true, post: data.post };
  const details = [
    ...(data?.errors ?? []).map((e) => `${e.path.slice(1)}: ${e.message}`),
    ...(data?.needs?.length ? [`needs ${data.needs.join(', ')}`] : []),
  ];
  const message = data?.error ?? `The server answered ${status}.`;
  return {
    ok: false,
    message: details.length ? `${message} (${details.join('; ')})` : message,
  };
}

type Studio = typeof import('../../../studio/index');

/**
 * The words of a recording (a spoken direction, or the dictation into a text field): upload it,
 * and get its text. The server deletes the audio.
 */
export async function speechToText(
  store: Store,
  ui: Studio,
  id: string,
  take: Blob,
): Promise<DirectAnswer> {
  try {
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    const fileUrl = await ui.uploadFile(
      store,
      id,
      take,
      `direction-${stamp}.${ui.extensionOf(take.type)}`,
      'voice',
    );
    const { status, data } = await api<{ text?: string; error?: string }>(
      store,
      `/studio/api/posts/${encodeURIComponent(id)}/direction`,
      { url: fileUrl, media_type: take.type },
    );
    return status === 200 && typeof data?.text === 'string'
      ? { ok: true, text: data.text }
      : { ok: false, message: data?.error ?? `The server answered ${status}.` };
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
}

/** One post in the studio editor (server/studio-api.ts). */
export default class StudioPostRoute extends Route {
  @service declare store: Store;
  @service declare router: RouterService;

  async model({ id }: { id: string }) {
    const url = `/studio/api/posts/${encodeURIComponent(id)}`;
    const answer = await api<Answer>(this.store, url);
    if (answer.status === 404) throw new Error(`No post has the id ${id}.`);
    const first = resultOf(answer);
    if (!first.ok) {
      // The session ended (the API answers with the sign-in page): sign in again.
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    const setCafe = async (cafe_id: string | null) =>
      resultOf(
        await api<Answer>(this.store, `${url}/cafe`, { cafe_id }, 'PUT'),
      );
    return {
      post: first.post,
      searchCafes: async (q: string) =>
        (
          await api<{ cafes: CafeSummary[] }>(
            this.store,
            `/studio/api/cafes?q=${encodeURIComponent(q)}`,
          )
        ).data?.cafes ?? [],
      setCafe,
      uploadPhoto: async (file: File): Promise<PostResult> => {
        const ui = this.modelFor(
          'studio',
        ) as typeof import('../../../studio/index');
        try {
          const photo = await ui.uploadPhoto(this.store, id, file);
          return resultOf(
            await api<Answer>(this.store, `${url}/photos`, photo),
          );
        } catch (error) {
          return { ok: false, message: (error as Error).message };
        }
      },
      photoCaption: async (photoId: string, caption: string) =>
        resultOf(
          await api<Answer>(
            this.store,
            `${url}/photos/${encodeURIComponent(photoId)}`,
            { caption },
            'PATCH',
          ),
        ),
      photoOrder: async (order: string[]) =>
        resultOf(
          await api<Answer>(this.store, `${url}/photos`, { order }, 'PATCH'),
        ),
      removePhoto: async (photoId: string) =>
        resultOf(
          await api<Answer>(
            this.store,
            `${url}/photos/${encodeURIComponent(photoId)}`,
            {},
            'DELETE',
          ),
        ),
      newCafe: async (name: string): Promise<PostResult> => {
        const made = await api<{ cafe?: CafeDetail; error?: string }>(
          this.store,
          '/studio/api/cafes',
          { name },
        );
        return made.data?.cafe
          ? setCafe(made.data.cafe.id)
          : {
              ok: false,
              message:
                made.data?.error ?? `The server answered ${made.status}.`,
            };
      },
      ui: this.modelFor('studio') as Studio,
      speech: (take: Blob) =>
        speechToText(this.store, this.modelFor('studio') as Studio, id, take),
      save: async (fields: PostFields) =>
        resultOf(await api<Answer>(this.store, url, fields, 'PATCH')),
      setStatus: async (to: PostStatus) =>
        resultOf(await api<Answer>(this.store, `${url}/status`, { to })),
      /** Deletes the post, then goes back to the posts. */
      remove: async (): Promise<
        { ok: true } | { ok: false; message: string }
      > => {
        const { status, data } = await api<{
          deleted?: string;
          error?: string;
        }>(this.store, url, {}, 'DELETE');
        if (status !== 200 || !data?.deleted)
          return {
            ok: false,
            message: data?.error ?? `The server answered ${status}.`,
          };
        void this.router.transitionTo('studio.index');
        return { ok: true };
      },
    };
  }
}
