import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';

/**
 * The outer screen of the iPhone Duo: 466 by about 680 px, with the system controls in a rail
 * at the right. Safari lets the page draw under that rail, so the studio puts its menu and the
 * actions of the page there. No other phone is this wide and this short in portrait.
 * shortcut: a size, not a device check (WebKit gives none); revisit when WebKit has one.
 */
export const RAIL_QUERY =
  '(orientation: portrait) and (min-width: 440px) and (max-width: 520px) and (max-height: 720px)';

/** Whether the studio shows the rail, and where a page puts its actions in it. */
export default class StudioRailService extends Service {
  @tracked on = false;
  @tracked slot: HTMLElement | null = null;

  constructor(owner: Owner) {
    super(owner);
    if (typeof matchMedia === 'undefined') return;
    const query = matchMedia(RAIL_QUERY);
    this.on = query.matches;
    const change = (event: MediaQueryListEvent) => (this.on = event.matches);
    query.addEventListener('change', change);
    registerDestructor(this, () => query.removeEventListener('change', change));
  }
}

declare module '@ember/service' {
  interface Registry {
    'studio-rail': StudioRailService;
  }
}
