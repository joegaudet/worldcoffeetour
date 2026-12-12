import Controller from '@ember/controller';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type RouterService from '@ember/routing/router-service';
import type StudioCrumbsService from 'worldcoffeetour/services/studio-crumbs';

/**
 * The query param of the post page. On a phone the page shows the review of the post first:
 * `edit` is then empty. `form` shows the form, and `photos` shows the form at its photos.
 */
export default class StudioPostController extends Controller {
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;
  @service declare router: RouterService;
  queryParams = ['edit'];
  @tracked edit = '';

  setEdit = (what: string) => {
    this.edit = what;
  };

  /** The Interview of a post: its capture, at the Talk step. */
  interview = (id: string) =>
    void this.router.transitionTo('studio.capture', id, {
      queryParams: { step: 'tell' },
    });
}
