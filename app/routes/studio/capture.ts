import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import type RouterService from '@ember/routing/router-service';
import { api } from 'worldcoffeetour/utils/api';
import { resultOf, type Answer } from './post';
import type {
  CafeDetail,
  CafeSummary,
  PostFields,
} from '../../../server/posts-store';
import type { PostResult } from '../../../studio/types';
import type {
  DirectAnswer,
  PolishAnswer,
  PolishRequest,
  PublishAnswer,
} from '../../../studio/capture-page';

type Studio = typeof import('../../../studio/index');

/** The cafe capture of one draft (studio/capture-page.gts, server/studio-api.ts). */
export default class StudioCaptureRoute extends Route {
  @service declare store: Store;
  @service declare router: RouterService;

  async model({ id }: { id: string }) {
    const url = `/studio/api/posts/${encodeURIComponent(id)}`;
    const ui = this.modelFor('studio') as Studio;
    const first = resultOf(await api<Answer>(this.store, url));
    if (!first.ok) {
      // The session ended (the API answers with the sign-in page): sign in again.
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    const failed = (error: unknown): PostResult => ({
      ok: false,
      message: (error as Error).message,
    });
    const setCafe = async (cafe_id: string | null) =>
      resultOf(
        await api<Answer>(this.store, `${url}/cafe`, { cafe_id }, 'PUT'),
      );
    // The Ask phase: the Interviewer of the draft, when the server has one (else 503).
    const interview =
      (await ui
        .connectInterview(async () => {
          const { status, data } = await api<{
            session: string;
            user: string;
            token: string;
            expiresAt: string;
          }>(this.store, `${url}/interview`, {});
          return status === 200 && data?.token ? data : null;
        })
        .catch(() => null)) ?? undefined;
    const stamp = () =>
      new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    return {
      post: first.post,
      ui,
      interview,
      searchCafes: async (q: string) =>
        (
          await api<{ cafes: CafeSummary[] }>(
            this.store,
            `/studio/api/cafes?q=${encodeURIComponent(q)}`,
          )
        ).data?.cafes ?? [],
      setCafe,
      newCafe: async (name: string): Promise<PostResult> => {
        // The phone is at the cafe: its position gives the pin, the city and the country.
        const made = await api<{ cafe?: CafeDetail; error?: string }>(
          this.store,
          '/studio/api/cafes',
          await ui.locateCafe(name),
        );
        return made.data?.cafe
          ? setCafe(made.data.cafe.id)
          : {
              ok: false,
              message:
                made.data?.error ?? `The server answered ${made.status}.`,
            };
      },
      media: async (
        file: Blob,
        kind: 'photo' | 'video',
      ): Promise<PostResult> => {
        try {
          const body = kind === 'photo' ? await ui.jpegOf(file) : file;
          const name = `${kind === 'photo' ? 'photo' : 'clip'}-${stamp()}`;
          const [size, fileUrl, poster] = await Promise.all([
            kind === 'photo'
              ? ui.sizeOf(body)
              : Promise.resolve({ width: null, height: null }),
            ui.uploadFile(
              this.store,
              id,
              body,
              `${name}.${ui.extensionOf(body.type)}`,
              kind,
            ),
            kind === 'video' ? ui.posterOf(file) : Promise.resolve(null),
          ]);
          const poster_url = poster
            ? await ui.uploadFile(
                this.store,
                id,
                poster,
                `${name}-poster.jpg`,
                'photo',
              )
            : null;
          return resultOf(
            await api<Answer>(this.store, `${url}/photos`, {
              url: fileUrl,
              ...size,
              media_type: body.type,
              ...(poster_url ? { poster_url } : {}),
            }),
          );
        } catch (error) {
          return failed(error);
        }
      },
      voice: async (take: Blob): Promise<PostResult> => {
        try {
          const [fileUrl, seconds] = await Promise.all([
            ui.uploadFile(
              this.store,
              id,
              take,
              `voice-${stamp()}.${ui.extensionOf(take.type)}`,
              'voice',
            ),
            ui.durationOf(take),
          ]);
          const made = resultOf(
            await api<Answer>(this.store, `${url}/narrations`, {
              url: fileUrl,
              media_type: take.type,
              ...(seconds ? { duration_seconds: seconds } : {}),
            }),
          );
          // Transcribe at once: the take is the last one of the post.
          const last = made.ok ? made.post.narrations.at(-1) : undefined;
          return last
            ? resultOf(
                await api<Answer>(
                  this.store,
                  `${url}/narrations/${encodeURIComponent(last.id)}/transcribe`,
                  {},
                ),
              )
            : made;
        } catch (error) {
          return failed(error);
        }
      },
      transcribe: async (narrationId: string) =>
        resultOf(
          await api<Answer>(
            this.store,
            `${url}/narrations/${encodeURIComponent(narrationId)}/transcribe`,
            {},
          ),
        ),
      correct: async (narrationId: string, transcript: string) =>
        resultOf(
          await api<Answer>(
            this.store,
            `${url}/narrations/${encodeURIComponent(narrationId)}`,
            { transcript },
            'PATCH',
          ),
        ),
      /** A spoken direction: upload it, and get its text. The server deletes the audio. */
      direct: async (take: Blob): Promise<DirectAnswer> => {
        try {
          const fileUrl = await ui.uploadFile(
            this.store,
            id,
            take,
            `direction-${stamp()}.${ui.extensionOf(take.type)}`,
            'voice',
          );
          const { status, data } = await api<{ text?: string; error?: string }>(
            this.store,
            `${url}/direction`,
            { url: fileUrl, media_type: take.type },
          );
          return status === 200 && typeof data?.text === 'string'
            ? { ok: true, text: data.text }
            : {
                ok: false,
                message: data?.error ?? `The server answered ${status}.`,
              };
        } catch (error) {
          return { ok: false, message: (error as Error).message };
        }
      },
      removeMedia: async (photoId: string) =>
        resultOf(
          await api<Answer>(
            this.store,
            `${url}/photos/${encodeURIComponent(photoId)}`,
            {},
            'DELETE',
          ),
        ),
      /** Deletes the draft, then goes to the posts. */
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
      polish: async (input: PolishRequest): Promise<PolishAnswer> => {
        const { status, data } = await api<
          Omit<Extract<PolishAnswer, { ok: true }>, 'ok'> & { error?: string }
        >(this.store, `${url}/polish`, input);
        return status === 200 && data && !data.error
          ? { ok: true, ...data }
          : {
              ok: false,
              message: data?.error ?? `The server answered ${status}.`,
            };
      },
      save: async (fields: Partial<PostFields>) =>
        resultOf(await api<Answer>(this.store, url, fields, 'PATCH')),
      schedule: async (at: string | null) =>
        resultOf(
          await api<Answer>(this.store, `${url}/schedule`, { at }, 'PUT'),
        ),
      publish: async (): Promise<PublishAnswer> => {
        const answer = await api<Answer & { state?: string }>(
          this.store,
          `${url}/publish`,
          {},
        );
        if (answer.status === 202) return { ok: true, working: true };
        const result = resultOf(answer);
        return result.ok ? { ok: true, post: result.post } : result;
      },
    };
  }
}
