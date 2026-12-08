import Service, { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';

/** The counts of the studio sidebar: the comments that wait for review. */
export default class StudioCountsService extends Service {
  @service declare store: Store;
  @tracked pending = 0;

  load = async () => {
    const { data } = await api<{ pending?: number }>(
      this.store,
      '/studio/api/comments/count',
    );
    this.pending = data?.pending ?? 0;
  };
}

declare module '@ember/service' {
  interface Registry {
    'studio-counts': StudioCountsService;
  }
}
