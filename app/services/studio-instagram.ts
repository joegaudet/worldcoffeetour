import Service, { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import type Store from 'worldcoffeetour/services/store';
import type StudioListsService from 'worldcoffeetour/services/studio-lists';
import { api } from 'worldcoffeetour/utils/api';
import type { SyncResult } from '../../server/ig-sync';
import type { SyncAnswer } from '../../studio/instagram-check';

/**
 * The Instagram sync of the studio: "Check Instagram" of the posts page, and of the menu on the
 * iPhone Duo. It is the same sync as the daily cron.
 */
export default class StudioInstagramService extends Service {
  @service declare store: Store;
  @service declare router: RouterService;
  @service('studio-lists') declare lists: StudioListsService;

  check = async (): Promise<SyncAnswer> => {
    const answer = await api<SyncResult & { error?: string }>(
      this.store,
      '/studio/api/instagram/sync',
      {},
    );
    if (answer.status !== 200 || !answer.data || answer.data.error)
      return {
        ok: false,
        message: answer.data?.error ?? `The server answered ${answer.status}.`,
      };
    // The new drafts go in the list.
    if (answer.data.added.length) {
      this.lists.clear();
      if (this.router.isActive('studio.index')) void this.router.refresh();
    }
    return { ok: true, result: answer.data };
  };
}

declare module '@ember/service' {
  interface Registry {
    'studio-instagram': StudioInstagramService;
  }
}
