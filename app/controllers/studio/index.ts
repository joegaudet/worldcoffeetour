import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import type { StatusFilter } from '../../../studio/types';

/** The query params of the posts list: the status filter and the search words. */
export default class StudioIndexController extends Controller {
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
