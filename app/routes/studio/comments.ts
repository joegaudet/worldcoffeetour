import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type { StudioComments } from '../../../studio/types';
import type StudioCountsService from 'worldcoffeetour/services/studio-counts';

/** The moderation of the readers' comments (server/studio-api.ts). */
export default class StudioCommentsRoute extends Route {
  @service declare store: Store;
  @service declare studioCounts: StudioCountsService;

  async model() {
    const { status, data } = await api<StudioComments>(
      this.store,
      '/studio/api/comments',
    );
    // The session ended (the API answers with the sign-in page): sign in again.
    if (status !== 200 || !data?.pending) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      data,
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
      setState: async (id: string, state: 'approved' | 'removed') => {
        const answer = await api<{ ok?: boolean }>(
          this.store,
          `/studio/api/comments/${encodeURIComponent(id)}`,
          { state },
          'PATCH',
        );
        // The sidebar badge counts the comments that still wait.
        void this.studioCounts.load();
        return answer.status === 200;
      },
    };
  }
}
