import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

/**
 * Where the breadcrumbs of a studio page go: the crumb row of the top bar in the studio shell.
 * The shell sets the element when it renders, and a page puts its crumbs there.
 */
export default class StudioCrumbsService extends Service {
  @tracked slot: HTMLElement | null = null;
}

declare module '@ember/service' {
  interface Registry {
    'studio-crumbs': StudioCrumbsService;
  }
}
