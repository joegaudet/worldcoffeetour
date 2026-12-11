import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { devicePosture } from '@ember-joinery/primitives/device-posture';

/**
 * Where the breadcrumbs of a studio page go: the crumb row of the top bar in the studio shell.
 * The shell sets the element when it renders, and a page puts its crumbs there.
 */
export default class StudioCrumbsService extends Service {
  @tracked slot: HTMLElement | null = null;
  #posture = devicePosture(this);

  /**
   * The open iPhone Duo in landscape, as the installed app: the posts list and one post show
   * side by side, so a tap on a post does not push a page.
   */
  get split(): boolean {
    const { chrome, posture } = this.#posture.current;
    return chrome === 'rail' && posture === 'openLandscape';
  }
  /**
   * The way back of a page that is pushed over a list (a post over the posts). The shell then
   * has a Back button in the place of the menu button of the rail. Null on the other pages.
   */
  @tracked back: { label: string; go: () => void } | null = null;
}

declare module '@ember/service' {
  interface Registry {
    'studio-crumbs': StudioCrumbsService;
  }
}
