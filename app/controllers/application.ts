import Controller from '@ember/controller';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';

export default class ApplicationController extends Controller {
  @service declare router: RouterService;

  /** True on a studio page: the reader frame (header, globe, dock) does not render there. */
  get studio(): boolean {
    return this.router.currentRouteName?.startsWith('studio') ?? false;
  }
}
