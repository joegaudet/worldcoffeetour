import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import type Owner from '@ember/owner';

/**
 * The iPhone Duo gives its outer screen as `screen`, 466 × 678, in the closed view and in the
 * open view (?rail=debug, Safari 27.2). No other iPhone or iPad has a screen this wide for its
 * height: they are at least 1.75 times as tall as they are wide, or more than 520 px wide.
 * shortcut: a screen size, not a device check (WebKit gives none).
 */
export function isRailScreen(width: number, height: number): boolean {
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  return short >= 440 && short <= 520 && long / short <= 1.6;
}

export type DuoView = 'closed' | 'open' | null;

/**
 * Which view of the Duo the page is in, from the width it lays out at
 * (`documentElement.clientWidth`): 466 closed, 951 open. Null on any other device.
 */
export function duoView(
  screenWidth: number,
  screenHeight: number,
  pageWidth: number,
): DuoView {
  if (!isRailScreen(screenWidth, screenHeight)) return null;
  return pageWidth <= Math.max(screenWidth, screenHeight) + 8
    ? 'closed'
    : 'open';
}

/**
 * What the studio does in each view. Closed, the system rail is at the right, over the last
 * 84 px of the page. In Safari it holds Safari's own buttons, so the page stops short of it
 * (`fit`). As the installed app it holds only the clock and the signal, so the studio puts
 * its menu and the actions of the page under them (`rail`). Open, there is no rail.
 */
export function railLayout(
  view: DuoView,
  installed: boolean,
  mode: RailMode,
): { rail: boolean; fit: boolean } {
  const closed = view === 'closed';
  const rail = mode === 'auto' ? closed && installed : mode === 'on';
  return { rail, fit: closed && !rail };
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
  /** Closed in Safari: the page stops short of Safari's rail. */
  @tracked fit = false;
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
      const installed = matchMedia('(display-mode: standalone)').matches;
      const view = duoView(
        screen.width,
        screen.height,
        document.documentElement.clientWidth,
      );
      const layout = railLayout(view, installed, this.mode);
      this.on = layout.rail;
      this.fit = layout.fit;
      if (this.debug)
        this.numbers = {
          mode: this.mode,
          view: `${view ?? 'not a Duo'}`,
          rail: `${this.on}`,
          fit: `${this.fit}`,
          window: `${innerWidth} × ${innerHeight}`,
          client: `${document.documentElement.clientWidth} × ${document.documentElement.clientHeight}`,
          visual: `${visualViewport?.width ?? '?'} × ${visualViewport?.height ?? '?'}`,
          screen: `${screen.width} × ${screen.height}`,
          safe: `top ${s.paddingTop} right ${right} bottom ${s.paddingBottom} left ${left}`,
          pointer: matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine',
          app: installed ? 'installed' : 'browser',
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
