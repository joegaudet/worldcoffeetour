import Route from '@ember/routing/route';

/**
 * The studio. Its components are in `studio/` (outside `app/`), so only this import() loads them,
 * and the reader pages do not. The server sends the studio as a page shell: no server render.
 */
export default class StudioRoute extends Route {
  async model() {
    return await import('../../studio/index');
  }
}
