import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import type RouterService from '@ember/routing/router-service';
import { api } from 'worldcoffeetour/utils/api';
import type { StatusFilter, StudioPostList } from '../../../studio/types';
import type { SyncResult } from '../../../server/ig-sync';
import type { SyncAnswer } from '../../../studio/instagram-check';

type Params = { status: StatusFilter; q: string };

/** The studio home: the posts list (server/studio-api.ts). */
export default class StudioIndexRoute extends Route {
  @service declare store: Store;
  @service declare router: RouterService;

  queryParams = {
    status: { refreshModel: true },
    q: { refreshModel: true },
  };

  async model({ status, q }: Params) {
    const query = new URLSearchParams();
    if (status !== 'all') query.set('status', status);
    if (q) query.set('q', q);
    const { status: code, data } = await api<StudioPostList>(
      this.store,
      `/studio/api/posts?${query}`,
    );
    // The session ended (the API answers with the sign-in page): sign in again.
    if (code !== 200 || !data) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname + location.search)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      list: data,
      checkInstagram: async (): Promise<SyncAnswer> => {
        const answer = await api<SyncResult & { error?: string }>(
          this.store,
          '/studio/api/instagram/sync',
          {},
        );
        if (answer.status !== 200 || !answer.data || answer.data.error)
          return {
            ok: false,
            message:
              answer.data?.error ?? `The server answered ${answer.status}.`,
          };
        // The new drafts go in the list.
        if (answer.data.added.length) void this.refresh();
        return { ok: true, result: answer.data };
      },
      /** A new draft for a cafe capture, then its capture page. */
      newCapture: async () => {
        const now = new Date();
        const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const made = await api<{ post?: { id: string }; error?: string }>(
          this.store,
          '/studio/api/posts',
          {
            title: 'New capture',
            slug: `capture-${now.toISOString().replace(/\D/g, '').slice(0, 14)}`,
            visited_on: day,
          },
        );
        if (made.data?.post)
          void this.router.transitionTo('studio.capture', made.data.post.id);
      },
      /** A new draft with no capture, then its editor. */
      newPost: async () => {
        const now = new Date();
        const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const made = await api<{ post?: { id: string }; error?: string }>(
          this.store,
          '/studio/api/posts',
          {
            title: 'New post',
            slug: `post-${now.toISOString().replace(/\D/g, '').slice(0, 14)}`,
            visited_on: day,
          },
        );
        if (made.data?.post)
          void this.router.transitionTo('studio.post', made.data.post.id);
      },
      /** Archives a post, then shows the list again. */
      archive: async (
        id: string,
      ): Promise<{ ok: true } | { ok: false; message: string }> => {
        const { status, data } = await api<{ error?: string }>(
          this.store,
          `/studio/api/posts/${encodeURIComponent(id)}/status`,
          { to: 'archived' },
        );
        if (status !== 200)
          return {
            ok: false,
            message: data?.error ?? `The server answered ${status}.`,
          };
        void this.refresh();
        return { ok: true };
      },
      /** Deletes a draft or an archived post, then shows the list again. */
      remove: async (
        id: string,
      ): Promise<{ ok: true } | { ok: false; message: string }> => {
        const { status, data } = await api<{
          deleted?: string;
          error?: string;
        }>(
          this.store,
          `/studio/api/posts/${encodeURIComponent(id)}`,
          {},
          'DELETE',
        );
        if (status !== 200 || !data?.deleted)
          return {
            ok: false,
            message: data?.error ?? `The server answered ${status}.`,
          };
        void this.refresh();
        return { ok: true };
      },
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
    };
  }
}
