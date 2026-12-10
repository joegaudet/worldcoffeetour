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

/** The Duo's inner screen, long side, in CSS px. */
const OPEN_WIDTH = 951;

/**
 * The width of the strip of screen past the page, where the Duo shows its system rail: the
 * screen's width for the way the phone is turned, less the page's. iOS keeps `screen` at
 * 466 × 678 when the phone turns, so the side to use comes from the page's own shape.
 * Closed, the strip is 84 px either way up: 466 − 382 in portrait, 678 − 594 in landscape.
 * Open, `screen` stays the outer screen; the inner screen is 951 px wide in landscape
 * (867 + 84, measured in the app), and portrait has no strip.
 */
export function railStrip(
  screenWidth: number,
  screenHeight: number,
  pageWidth: number,
  pageHeight: number,
): number {
  if (!isRailScreen(screenWidth, screenHeight)) return 0;
  const landscape = pageWidth > pageHeight;
  const long = Math.max(screenWidth, screenHeight);
  // shortcut: the inner screen's width is measured, not read; upgrade if WebKit gives it.
  const side = landscape
    ? pageWidth > long
      ? OPEN_WIDTH
      : long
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
): { mode: RailMode; keep: RailMode | null; debug?: true } {
  const asked = new URLSearchParams(search).get('rail');
  const stored: RailMode = kept === 'on' || kept === 'off' ? kept : 'auto';
  if (asked === 'on' || asked === 'off') return { mode: asked, keep: asked };
  if (asked === 'auto') return { mode: 'auto', keep: null };
  const held = { mode: stored, keep: stored === 'auto' ? null : stored };
  return asked === 'debug' ? { ...held, debug: true } : held;
}

/**
 * The side of the page the strip is on. In landscape turned 90°, the Duo has the strip at the
 * left, on the camera side. The app also gives 90° in the closed portrait view, where the strip
 * is at the right, so the page's shape decides too.
 */
export function railSide(
  angle: number | undefined,
  landscape: boolean,
): 'left' | 'right' {
  return landscape && angle === 90 ? 'left' : 'right';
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

/**
 * One test tile past the page edge, where the Duo has its strip. A fixed tile there did not
 * show (measured), so this one is in the document, and the studio's viewport tag stops iOS
 * from the zoom that fits it in the page. It shows the turn, and goes green on a tap.
 * shortcut: remove once the device shows whether the strip paints.
 */
function stripTile(side: 'left' | 'right'): HTMLElement {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.textContent = `${screen.orientation?.angle ?? '?'}°`;
  tile.dataset['testid'] = 'duo-strip-tile';
  tile.style.cssText =
    `position:absolute;top:220px;${side === 'left' ? 'right' : 'left'}:100%;` +
    'width:84px;height:60px;z-index:99;border:0;background:#e879f9;color:#000;' +
    'font:700 16px/60px sans-serif;text-align:center';
  tile.addEventListener('click', () => {
    tile.style.background = '#4ade80';
  });
  document.documentElement.style.position = 'relative';
  document.documentElement.append(tile);
  for (const el of [document.documentElement, document.body])
    el.style.overflow = 'visible';
  document.documentElement.style.touchAction = 'pan-y pinch-zoom';
  return tile;
}

/** Whether the studio shows the rail, and where a page puts its actions in it. */
export default class StudioRailService extends Service {
  @tracked on = false;
  @tracked slot: HTMLElement | null = null;
  @tracked debug = false;
  @tracked side: 'left' | 'right' = 'right';
  /** The turn the device gives, shown in the rail while the sides are measured. */
  @tracked turn = '';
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
      const installed =
        matchMedia('(display-mode: standalone)').matches ||
        (navigator as { standalone?: boolean }).standalone === true;
      const strip = railStrip(
        screen.width,
        screen.height,
        innerWidth,
        innerHeight,
      );
      // The installed app's page stops at the strip, and nothing paints past it (the strip test,
      // ?rail=probe, on the device). So the rail is a column inside the page, beside the strip.
      this.on = railOn(strip, installed, this.mode);
      this.turn = `${screen.orientation?.angle ?? '?'}°`;
      this.side = railSide(screen.orientation?.angle, innerWidth > innerHeight);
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
        side: this.side,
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
    let tile: HTMLElement | null = null;
    const testStrip = () => {
      tile?.remove();
      const installed =
        matchMedia('(display-mode: standalone)').matches ||
        (navigator as { standalone?: boolean }).standalone === true;
      tile =
        installed && isRailScreen(screen.width, screen.height)
          ? stripTile(this.side)
          : null;
    };
    check();
    testStrip();
    window.addEventListener('resize', check);
    window.addEventListener('resize', testStrip);
    registerDestructor(this, () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('resize', testStrip);
      probe.remove();
      tile?.remove();
    });
  }
}

declare module '@ember/service' {
  interface Registry {
    'studio-rail': StudioRailService;
  }
}
