import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';
import { isRailInset } from '@ember-joinery/primitives/system-rail';
import type { ShellToolbarMode } from '@ember-joinery/ember';

/** Joinery's AppShell finds the iPhone Duo rail itself (`@toolbar`); this is only the switch. */
export type RailMode = ShellToolbarMode;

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

/** The switch of the studio's rail (`?rail=`), and the readout of `?rail=debug`. */
export default class StudioRailService extends Service {
  @tracked mode: RailMode = 'auto';
  @tracked debug = false;
  @tracked numbers: RailNumbers = {};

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

    if (!this.debug) return;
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
      this.numbers = {
        mode: this.mode,
        rail: `auto says ${isRailInset(left, right)}`,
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
