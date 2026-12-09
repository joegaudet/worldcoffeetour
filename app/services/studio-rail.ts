import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';

/**
 * The iPhone Duo outer screen puts the system controls in a rail at the right, in portrait and
 * in landscape. Safari gives the rail as a safe area: `safe-area-inset-right` is 84 px, and
 * the left inset is 0. Other iPhones have no side insets in portrait, and the same inset at
 * each side in landscape. So a large inset at one side only is the rail.
 * shortcut: a shape of the safe areas, not a device check (WebKit gives none).
 */
export function isRailInset(left: number, right: number): boolean {
  return Math.abs(right - left) >= 40;
}

/** Whether the studio shows the rail, and where a page puts its actions in it. */
export default class StudioRailService extends Service {
  @tracked on = false;
  @tracked slot: HTMLElement | null = null;

  constructor(owner: Owner) {
    super(owner);
    if (typeof document === 'undefined') return;
    // CSS gives the safe areas only through env(), so a hidden element reads them.
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;' +
      'padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)';
    document.body.append(probe);
    const check = () => {
      const style = getComputedStyle(probe);
      this.on = isRailInset(
        parseFloat(style.paddingLeft) || 0,
        parseFloat(style.paddingRight) || 0,
      );
    };
    check();
    window.addEventListener('resize', check);
    registerDestructor(this, () => {
      window.removeEventListener('resize', check);
      probe.remove();
    });
  }
}

declare module '@ember/service' {
  interface Registry {
    'studio-rail': StudioRailService;
  }
}
