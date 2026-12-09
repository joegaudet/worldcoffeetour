import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';

/**
 * The outer screen of the iPhone Duo: about 466 px wide, with the system controls in a rail at
 * the right. Safari lets the page draw under that rail, so the studio puts its menu and the
 * actions of the page there. The screen is short for a phone: Safari shows about 680 px of it,
 * an installed app more. Other phones are more than 1.8 times as tall as they are wide.
 * shortcut: a shape, not a device check (WebKit gives none); revisit when WebKit has one.
 */
export function isRailScreen(width: number, height: number): boolean {
  return (
    height > width && width >= 400 && width <= 560 && height / width <= 1.75
  );
}

/** Whether the studio shows the rail, and where a page puts its actions in it. */
export default class StudioRailService extends Service {
  @tracked on = false;
  @tracked slot: HTMLElement | null = null;

  constructor(owner: Owner) {
    super(owner);
    if (typeof window === 'undefined') return;
    // A touch screen only: a narrow desktop window has the same shape.
    const touch = matchMedia('(pointer: coarse)');
    const check = () =>
      (this.on =
        touch.matches && isRailScreen(window.innerWidth, window.innerHeight));
    check();
    window.addEventListener('resize', check);
    registerDestructor(this, () => window.removeEventListener('resize', check));
  }
}

declare module '@ember/service' {
  interface Registry {
    'studio-rail': StudioRailService;
  }
}
