import Service, { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { buildWaiter } from '@ember/test-waiters';
import type RouterService from '@ember/routing/router-service';
import type Store from 'worldcoffeetour/services/store';
import { api } from 'worldcoffeetour/utils/api';

/**
 * Starts a cafe capture: the camera action of the studio shell, on each page, and the "New at a
 * cafe" button of the posts page.
 */
const waiter = buildWaiter('studio-capture:leave');
/** The time that the controls of the capture take to go out of the rail. */
const OUT_MS = 180;

export default class StudioCaptureService extends Service {
  @service declare store: Store;
  @service declare router: RouterService;

  /** The capture closes: its surface and its rail set go out before the posts show. */
  @tracked leaving = false;

  /**
   * Closes the capture. The shell closes the surface first, so the controls of the capture go
   * out of the rail with their motion. Then the posts show. Without this, the route change
   * removes the controls in one frame.
   */
  leave = () => {
    if (this.leaving) return;
    this.leaving = true;
    const token = waiter.beginAsync();
    setTimeout(() => {
      waiter.endAsync(token);
      const done = () => (this.leaving = false);
      void Promise.resolve(this.router.transitionTo('studio.index')).then(
        done,
        done,
      );
    }, OUT_MS);
  };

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
