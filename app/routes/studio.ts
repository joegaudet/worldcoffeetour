import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import type Transition from '@ember/routing/transition';
import type StudioController from 'worldcoffeetour/controllers/studio';

type Studio = typeof import('../../studio/index');

/** The kind that the user must read to see each studio page (server/studio-policy.ts). */
const NEEDS: Record<string, string> = {
  'studio.index': 'post',
  'studio.post': 'post',
  'studio.capture': 'post',
  'studio.cafes': 'cafe',
  'studio.cafe': 'cafe',
  'studio.comments': 'comment',
  'studio.users': 'user',
};
/** The first page of these that the user can see is the home of the user. */
const HOMES = [
  'studio.index',
  'studio.cafes',
  'studio.comments',
  'studio.users',
];

/**
 * The studio. Its components are in `studio/` (outside `app/`), so only this import() loads them,
 * and the reader pages do not. The server sends the studio as a page shell: no server render.
 */
export default class StudioRoute extends Route {
  @service declare router: RouterService;

  async model() {
    return await import('../../studio/index');
  }

  /** A page that the role does not allow goes to the home of the user (a moderator: comments). */
  afterModel(studio: Studio, transition: Transition) {
    const kind = NEEDS[transition.to?.name ?? ''];
    if (!kind || studio.can('read', kind)) return;
    const home = HOMES.find((route) => studio.can('read', NEEDS[route]!));
    if (home) this.router.replaceWith(home);
  }

  setupController(controller: StudioController, studio: Studio) {
    super.setupController(controller, studio);
    controller.user = studio.currentUser();
    if (studio.can('read', 'comment')) void controller.studioCounts.load();
  }
}
