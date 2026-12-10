import Service, { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';

/**
 * Starts a cafe capture: the camera action of the studio shell, on each page, and the "New at a
 * cafe" button of the posts page.
 */
export default class StudioCaptureService extends Service {
  @service declare store: Store;
  @service declare router: RouterService;

  /** A new draft for a cafe capture, then its capture page. */
  start = async () => {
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
  };
}

declare module '@ember/service' {
  interface Registry {
    'studio-capture': StudioCaptureService;
  }
}
