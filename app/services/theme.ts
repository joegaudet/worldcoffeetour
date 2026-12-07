import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';

export type Theme = 'light' | 'dark';
const KEY = 'wct-theme';

// The CARTO basemaps of the old site: Dark Matter, and Positron for the light theme.
const STYLES: Record<Theme, string> = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
};

/**
 * Light and dark. The script in the head (server/app.ts, THEME_SCRIPT) sets the theme before the
 * first paint; this service starts from it, and the switch saves the choice.
 */
export default class ThemeService extends Service {
  @tracked current: Theme = 'dark';

  constructor(owner: Owner) {
    super(owner);
    if (
      typeof document !== 'undefined' &&
      document.documentElement.dataset['theme'] === 'light'
    )
      this.current = 'light';
  }

  get mapStyle(): string {
    return STYLES[this.current];
  }

  toggle() {
    this.current = this.current === 'light' ? 'dark' : 'light';
    localStorage.setItem(KEY, this.current);
    document.documentElement.dataset['theme'] = this.current;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        'content',
        this.current === 'light' ? '#f5efe6' : '#0a0a0a',
      );
  }
}

declare module '@ember/service' {
  interface Registry {
    theme: ThemeService;
  }
}
