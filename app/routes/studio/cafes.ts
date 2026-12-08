import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type { CafeSummary } from '../../../server/posts-store';

/** All the cafes, for the cafes list (server/studio-api.ts). */
export default class StudioCafesRoute extends Route {
  @service declare store: Store;

  async model() {
    const { status, data } = await api<{ cafes: CafeSummary[] }>(
      this.store,
      '/studio/api/cafes?limit=1000',
    );
    // The session ended (the API answers with the sign-in page): sign in again.
    if (status !== 200 || !data?.cafes) {
      location.assign(
        `/studio/login?next=${encodeURIComponent(location.pathname)}`,
      );
      return new Promise<never>(() => {});
    }
    return {
      cafes: data.cafes,
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
    };
  }
}
