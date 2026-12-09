import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';

/**
 * The iPhone Duo outer screen puts the system controls in a rail at the right. We think
 * Safari gives the rail as a safe area (84 px at the right, 0 at the left), but the device
 * has not confirmed it: `?rail=debug` shows the real numbers.
 * shortcut: a shape of the safe areas, not a device check (WebKit gives none).
 */
export function isRailInset(left: number, right: number): boolean {
  return Math.abs(right - left) >= 40;
}

export type RailMode = 'auto' | 'on' | 'off';

/** The key the device keeps the switch under. */
export const RAIL_KEY = 'wct-studio-rail';

/**
 * The switch from the address (`?rail=on|off|auto|debug`) and the one the device keeps.
 * `keep` is what to store: `null` removes it.
 */
export function railSwitch(
  search: string,
  kept: string | null,
): { mode: RailMode; keep: RailMode | null; debug?: true } {
  const asked = new URLSearchParams(search).get('rail');
  const stored: RailMode = kept === 'on' || kept === 'off' ? kept : 'auto';
  if (asked === 'on' || asked === 'off') return { mode: asked, keep: asked };
  if (asked === 'auto') return { mode: 'auto', keep: null };
  const held = { mode: stored, keep: stored === 'auto' ? null : stored };
  return asked === 'debug' ? { ...held, debug: true } : held;
}

/** What the readout shows. */
export interface RailNumbers {
  [name: string]: string;
}

/** Whether the studio shows the rail, and where a page puts its actions in it. */
export default class StudioRailService extends Service {
  @tracked on = false;
  @tracked slot: HTMLElement | null = null;
  @tracked debug = false;
  @tracked numbers: RailNumbers = {};
  mode: RailMode = 'auto';

  constructor(owner: Owner) {
    super(owner);
    if (typeof document === 'undefined') return;
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(RAIL_KEY);
    } catch {
      // No storage (a private window): the switch lasts for this page only.
    }
    const sw = railSwitch(location.search, kept);
    this.mode = sw.mode;
    this.debug = sw.debug ?? false;
    try {
      if (sw.keep) localStorage.setItem(RAIL_KEY, sw.keep);
      else localStorage.removeItem(RAIL_KEY);
    } catch {
      // As above.
    }

    // CSS gives the safe areas only through env(), so a hidden element reads them.
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) ' +
      'env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
    const check = () => {
      const s = getComputedStyle(probe);
      const left = parseFloat(s.paddingLeft) || 0;
      const right = parseFloat(s.paddingRight) || 0;
      const auto = isRailInset(left, right);
      this.on = this.mode === 'auto' ? auto : this.mode === 'on';
      if (this.debug)
        this.numbers = {
          mode: this.mode,
          rail: `${this.on} (auto says ${auto})`,
          window: `${innerWidth} × ${innerHeight}`,
          client: `${document.documentElement.clientWidth} × ${document.documentElement.clientHeight}`,
          visual: `${visualViewport?.width ?? '?'} × ${visualViewport?.height ?? '?'}`,
          screen: `${screen.width} × ${screen.height}`,
          safe: `top ${s.paddingTop} right ${right} bottom ${s.paddingBottom} left ${left}`,
          pointer: matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine',
          app: matchMedia('(display-mode: standalone)').matches
            ? 'installed'
            : 'browser',
          agent: navigator.userAgent,
        };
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
