import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';
import type { StatusFilter, StudioPostList } from '../../../studio/types';

type Params = { status: StatusFilter; q: string };

/** The studio home: the posts list (server/studio-api.ts). */
export default class StudioIndexRoute extends Route {
  @service declare store: Store;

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
      ui: this.modelFor('studio') as typeof import('../../../studio/index'),
    };
  }
}
