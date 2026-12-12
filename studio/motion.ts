import { isTesting } from '@ember/debug';
import { Machine, State, transition } from '@switchyard-ts/core';
import { renderSettled } from '@ember/renderer';
import type RouterService from '@ember/routing/router-service';
import type Transition from '@ember/routing/transition';

/**
 * How a change of page moves. `push`: a list to one of its items. `pop`: the item to its list.
 * `swap`: an item to a different item of the same list.
 */
export type Motion = 'push' | 'pop' | 'swap';

/** Each list of the studio, and the route of its items. */
const ITEM_OF: Record<string, string> = {
  'studio.index': 'studio.post',
  'studio.cafes': 'studio.cafe',
};

/** The motion between two routes. A tab to a tab, and a filter of a list, have none. */
export function motionOf(
  from: string | undefined,
  to: string | undefined,
): Motion | undefined {
  if (!from || !to) return undefined;
  if (ITEM_OF[from] === to) return 'push';
  if (ITEM_OF[to] === from) return 'pop';
  if (from === to && Object.values(ITEM_OF).includes(to)) return 'swap';
  return undefined;
}

/** Where a motion is. */
export class MotionState extends State {
  declare private readonly brand: never;
  /** No motion runs. */
  static Idle = MotionState.of('idle');
  /** The browser has the picture of the old page, and the new page comes into the document. */
  static Changing = MotionState.of('changing');
  /** The new page is in the document, and the pictures move. */
  static Moving = MotionState.of('moving');
}

/**
 * One motion of the studio, from its start to its end. While the page changes, no new motion
 * begins: the route changes of that time are its own (its retry, a placeholder page). While the
 * pictures move, a new motion (a quick Back) cuts this one short.
 */
export class StudioMotion extends Machine<MotionState> {
  /** The motion that runs. */
  motion: Motion | undefined;

  @transition({ from: MotionState.Idle, to: MotionState.Changing })
  @transition({ from: MotionState.Moving, to: MotionState.Changing })
  begin(motion: Motion) {
    this.motion = motion;
  }

  @transition({ from: MotionState.Changing, to: MotionState.Moving })
  changed() {}

  /** The pictures are at their places. Also the end of a change that the browser did not show. */
  @transition({ from: MotionState.Changing, to: MotionState.Idle })
  @transition({ from: MotionState.Moving, to: MotionState.Idle })
  ended() {
    this.motion = undefined;
  }
}

/**
 * Runs each change between a list and its item inside a view transition, the same way as the
 * Joinery `NavigationStack`. The browser shows the picture of the old page until the new page
 * has its data, so no placeholder page shows between them. `data-nav` on the document says which
 * motion runs; studio.css has the motions. Returns the function that stops it.
 */
export function studioMotion(
  router: RouterService,
  state: StudioMotion,
): () => void {
  /** The view transition of the motion that runs: a motion that was cut short is not it. */
  let current: ViewTransition | undefined;
  const animate = (transition: Transition) => {
    const motion = motionOf(transition.from?.name, transition.to?.name);
    // A change of the query only (Edit of a post) is not a change of page.
    const samePage =
      motion === 'swap' &&
      transition.from?.params?.['id'] === transition.to?.params?.['id'];
    // A test's settled() cannot wait for the browser to start a view transition: none in a test.
    if (!state.can.begin || isTesting() || !motion || samePage) return;
    if (
      !('startViewTransition' in document) ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    // A new motion while one moves (a quick Back): the old one ends at once, and this one runs.
    current?.skipTransition();
    state.begin(motion);
    const root = document.documentElement;
    // Before the picture of the old page: the CSS names the parts that move only with this.
    root.dataset['nav'] = motion;
    transition.abort();
    const view = document.startViewTransition(async () => {
      try {
        await transition.retry().followRedirects();
      } catch {
        // An abort or an error: the view transition ends with the page that is there.
      }
      await renderSettled();
      if (current === view) state.changed();
    });
    current = view;
    // `ready` rejects when the browser skips the animation (a hidden page): the change is done.
    view.ready.catch(() => {});
    void view.finished.finally(() => {
      if (current !== view) return;
      current = undefined;
      delete root.dataset['nav'];
      state.ended();
    });
  };
  router.on('routeWillChange', animate);
  return () => router.off('routeWillChange', animate);
}
