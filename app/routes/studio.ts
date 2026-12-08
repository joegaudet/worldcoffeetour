import Route from '@ember/routing/route';
import type StudioController from 'worldcoffeetour/controllers/studio';

/**
 * The studio. Its components are in `studio/` (outside `app/`), so only this import() loads them,
 * and the reader pages do not. The server sends the studio as a page shell: no server render.
 */
export default class StudioRoute extends Route {
  async model() {
    return await import('../../studio/index');
  }

  setupController(
    controller: StudioController,
    model: Awaited<ReturnType<StudioRoute['model']>>,
  ) {
    super.setupController(controller, model);
    void controller.studioCounts.load();
  }
}
