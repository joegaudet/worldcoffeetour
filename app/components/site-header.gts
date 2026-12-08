import Component from '@glimmer/component';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import type PaletteService from 'worldcoffeetour/services/palette';
import type ThemeService from 'worldcoffeetour/services/theme';
import PassportStamp from './passport-stamp';
import SiteMenu from './site-menu';

/** The header: the brand, the search (the Scribe palette), the theme switch and the pages. */
export default class SiteHeader extends Component {
  @service declare palette: PaletteService;
  @service declare theme: ThemeService;

  get themeLabel() {
    return this.theme.current === 'light'
      ? 'Switch to dark mode'
      : 'Switch to light mode';
  }

  open = () => this.palette.open();
  toggle = () => this.theme.toggle();

  <template>
    <a class="skip" href="#main">Skip to content</a>
    <header class="site-header">
      <LinkTo @route="index" class="brand"><PassportStamp
          class="brand-mark"
        /><span>World Coffee Tour</span></LinkTo>
      <button
        class="search-btn"
        type="button"
        aria-label="Search, or press Command K"
        {{on "click" this.open}}
      >
        <span aria-hidden="true">⌕</span><span class="search-label">Search
          cafes, cities…</span><kbd>⌘K</kbd>
      </button>
      <nav class="site-nav" aria-label="Main"><LinkTo
          @route="index"
        >Tour</LinkTo><LinkTo @route="about">About</LinkTo></nav>
      <button
        class="theme-btn"
        type="button"
        aria-label={{this.themeLabel}}
        {{on "click" this.toggle}}
      ><span class="sun" aria-hidden="true">☀</span><span
          class="moon"
          aria-hidden="true"
        >☾</span></button>
      <SiteMenu />
    </header>
  </template>
}
