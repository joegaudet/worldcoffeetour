import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/** The `at` query parameter of a globe page: the stop in view. */
export default class GlobeController extends Controller {
  queryParams = ['at'];
  @tracked at: string | null = null;

  @action setAt(slug: string | null) {
    this.at = slug;
  }
}
