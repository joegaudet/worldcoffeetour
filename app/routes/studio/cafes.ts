import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import type StudioListsService from 'worldcoffeetour/services/studio-lists';
import { api } from 'worldcoffeetour/utils/api';
import type { CafeSummary } from '../../../server/posts-store';

/** All the cafes, for the cafes list (server/studio-api.ts). */
export default class StudioCafesRoute extends Route {
  @service declare store: Store;
  @service declare studioLists: StudioListsService;

  async model() {
    const url = '/studio/api/cafes?limit=1000';
    // A list that showed before shows at once, and takes the new data when it comes.
    const live = await this.studioLists.read(url, async () => {
      const { status, data } = await api<{ cafes: CafeSummary[] }>(
        this.store,
        url,
      );
      return status === 200 && data?.cafes ? data.cafes : undefined;
    });
    // The session ended (the API answers with the sign-in page): sign in again.
    if (!live) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      get cafes() {
        return live.value;
      },
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
    };
  }
}
