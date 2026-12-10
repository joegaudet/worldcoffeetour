import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import type RouterService from '@ember/routing/router-service';
import type StudioCaptureService from 'worldcoffeetour/services/studio-capture';
import { api } from 'worldcoffeetour/utils/api';
import type { StatusFilter, StudioPostList } from '../../../studio/types';
import type StudioInstagramService from 'worldcoffeetour/services/studio-instagram';
import type StudioListsService from 'worldcoffeetour/services/studio-lists';

type Params = { status: StatusFilter; q: string };

/** The studio home: the posts list (server/studio-api.ts). */
export default class StudioIndexRoute extends Route {
  @service declare store: Store;
  @service declare router: RouterService;
  @service declare studioCapture: StudioCaptureService;
  @service declare studioInstagram: StudioInstagramService;
  @service declare studioLists: StudioListsService;

  queryParams = {
    status: { refreshModel: true },
    q: { refreshModel: true },
  };

  async model({ status, q }: Params) {
    const query = new URLSearchParams();
    if (status !== 'all') query.set('status', status);
    if (q) query.set('q', q);
    const url = `/studio/api/posts?${query}`;
    // A list that showed before shows at once, and takes the new posts when they come.
    const live = await this.studioLists.read(url, async () => {
      const { status: code, data } = await api<StudioPostList>(this.store, url);
      return code === 200 && data ? data : undefined;
    });
    // The session ended (the API answers with the sign-in page): sign in again.
    if (!live) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname + location.search)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      get list() {
        return live.value;
      },
      checkInstagram: this.studioInstagram.check,
      /** A new draft for a cafe capture, then its capture page. */
      newCapture: this.studioCapture.start,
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
        this.studioLists.clear();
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
        this.studioLists.clear();
        void this.refresh();
        return { ok: true };
      },
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
    };
  }
}
