import Controller from '@ember/controller';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type StudioCrumbsService from 'worldcoffeetour/services/studio-crumbs';
import type { StatusFilter } from '../../../studio/types';

/** The query params of the posts list: the status filter and the search words. */
export default class StudioIndexController extends Controller {
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;
  queryParams = ['status', 'q'];
  @tracked status: StatusFilter = 'all';
  @tracked q = '';

  pickStatus = (status: StatusFilter) => {
    this.status = status;
  };

  search = (q: string) => {
    this.q = q;
  };
}
