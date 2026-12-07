import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import type StageService from 'worldcoffeetour/services/stage';
import type Transition from '@ember/routing/transition';

/**
 * After a move to a new page (not a query-parameter change and not the first page), the focus
 * goes to the heading of the page, so keyboard and screen reader users start there.
 */
export default class ApplicationRoute extends Route {
  @service declare router: RouterService;
  @service declare stage: StageService;

  beforeModel() {
    if (typeof document === 'undefined') return;
    this.stage.openStop = (stop) =>
      void this.router.transitionTo('coffee', stop.slug);
    this.router.on('routeDidChange', (transition: Transition) => {
      const from = transition.from;
      if (!from || from.name === transition.to?.name) return;
      requestAnimationFrame(() => {
        const heading = document.querySelector<HTMLElement>('main h1');
        if (!heading) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      });
    });
  }
}
