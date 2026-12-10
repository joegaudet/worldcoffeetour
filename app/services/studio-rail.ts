import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { isDestroyed, registerDestructor } from '@ember/destroyable';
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

/**
 * The width of the strip of screen past the page, where the Duo shows its system rail: the
 * screen's width for the way the phone is turned, less the page's. iOS keeps `screen` at
 * 466 × 678 when the phone turns, so the side to use comes from the page's own shape.
 * Closed, the strip is 84 px either way up: 466 − 382 in portrait, 678 − 594 in landscape.
 * Open, the page is wider than that screen, and the strip is 0.
 */
export function railStrip(
  screenWidth: number,
  screenHeight: number,
  pageWidth: number,
  pageHeight: number,
): number {
  if (!isRailScreen(screenWidth, screenHeight)) return 0;
  const landscape = pageWidth > pageHeight;
  const side = landscape
    ? Math.max(screenWidth, screenHeight)
    : Math.min(screenWidth, screenHeight);
  const strip = side - pageWidth;
  return strip >= 40 && strip <= 200 ? strip : 0;
}

/**
 * Whether the studio puts its rail in the strip. Safari's strip holds Safari's own buttons, so
 * only the installed app uses it. Safari's page already stops before the strip.
 */
export function railOn(
  strip: number,
  installed: boolean,
  mode: RailMode,
): boolean {
  return mode === 'auto' ? strip > 0 && installed : mode === 'on';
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
): { mode: RailMode; keep: RailMode | null; debug?: true; probe?: true } {
  const asked = new URLSearchParams(search).get('rail');
  const stored: RailMode = kept === 'on' || kept === 'off' ? kept : 'auto';
  if (asked === 'on' || asked === 'off') return { mode: asked, keep: asked };
  if (asked === 'auto') return { mode: 'auto', keep: null };
  const held = { mode: stored, keep: stored === 'auto' ? null : stored };
  // The probe draws test tiles into the Duo's strip; the rail stays off so it does not interfere.
  if (asked === 'probe')
    return { mode: 'off', keep: held.keep, debug: true, probe: true };
  return asked === 'debug' ? { ...held, debug: true } : held;
}

/** What the readout shows. */
export interface RailNumbers {
  [name: string]: string;
}

/** Where the rail is on the page, for the readout: left, top, width and height. */
function railAt(): string {
  const rail = document.querySelector('[data-testid="studio-rail"]');
  if (!rail) return 'none';
  const r = rail.getBoundingClientRect();
  return `x ${Math.round(r.left)}, y ${Math.round(r.top)}, ${Math.round(r.width)} × ${Math.round(r.height)}`;
}

/** Where the probe's tiles are, for the readout: number and left edge. */
function probeAt(): string {
  const tiles = [...document.querySelectorAll('.duo-probe-tile')];
  if (!tiles.length) return 'on, no tiles';
  return tiles
    .map(
      (t) =>
        `${t.textContent?.trim()}@${Math.round(t.getBoundingClientRect().left)}`,
    )
    .join(' ');
}

/** Whether the studio shows the rail, and where a page puts its actions in it. */
export default class StudioRailService extends Service {
  @tracked on = false;
  @tracked slot: HTMLElement | null = null;
  @tracked debug = false;
  /** ?rail=probe: test tiles in the strip, one for each way to place them. */
  @tracked probe = false;
  @tracked numbers: RailNumbers = {};
  mode: RailMode = 'auto';
  /** Fills the readout of ?rail=debug. */
  read: (s: CSSStyleDeclaration, strip: number, installed: boolean) => void =
    () => {};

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
    const askedDebug = sw.debug ?? false;
    const askedProbe = sw.probe ?? false;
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
      const installed =
        matchMedia('(display-mode: standalone)').matches ||
        (navigator as { standalone?: boolean }).standalone === true;
      const strip = railStrip(
        screen.width,
        screen.height,
        innerWidth,
        innerHeight,
      );
      // shortcut: the strip test and the readout show by themselves in the installed app on a
      // Duo, while the rail is measured on the device; remove both once the rail works there.
      const duoApp = installed && isRailScreen(screen.width, screen.height);
      this.probe = askedProbe || duoApp;
      this.on = railOn(strip, installed, this.probe ? 'off' : this.mode);
      this.debug = askedDebug || duoApp;
      // The rail sits past the page, in the strip: a fixed element there never shows, so it is
      // in the document, as wide as the strip (84 px when set by hand on another screen).
      const root = document.documentElement.style;
      root.setProperty('--studio-rail', `${strip || 84}px`);
      root.setProperty('--studio-rail-left', `${innerWidth}px`);
      // The rail renders after `on` changes, so the readout looks again a moment later.
      if (this.debug)
        setTimeout(() => {
          if (!isDestroyed(this)) this.read(s, strip, installed);
        }, 300);
    };
    this.read = (s: CSSStyleDeclaration, strip: number, installed: boolean) => {
      this.numbers = {
        mode: this.mode,
        strip: `${strip}`,
        rail: `${this.on}`,
        'rail at': railAt(),
        probe: this.probe ? probeAt() : 'off',
        turned: `${screen.orientation?.angle ?? '?'}° ${screen.orientation?.type ?? ''}`,
        scroll: `${document.documentElement.scrollWidth} wide`,
        window: `${innerWidth} × ${innerHeight}`,
        client: `${document.documentElement.clientWidth} × ${document.documentElement.clientHeight}`,
        visual: `${visualViewport?.width ?? '?'} × ${visualViewport?.height ?? '?'}`,
        screen: `${screen.width} × ${screen.height}`,
        safe: `top ${s.paddingTop} right ${s.paddingRight} bottom ${s.paddingBottom} left ${s.paddingLeft}`,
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
