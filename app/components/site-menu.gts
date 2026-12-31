import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import Glyph from './glyph';
import type PaletteService from 'worldcoffeetour/services/palette';
import type ThemeService from 'worldcoffeetour/services/theme';

/**
 * The menu of the header on narrow screens, where Tour and About do not fit: the pages,
 * Suggest a cafe, Instagram and the theme switch. Escape, a click outside and a choice close it.
 */
export default class SiteMenu extends Component {
  @service declare palette: PaletteService;
  @service declare theme: ThemeService;
  @tracked open = false;

  get themeItem() {
    return this.theme.current === 'light' ? 'Dark mode' : 'Light mode';
  }

  /** While open: Escape and a click outside close it. */
  dismiss = modifier((root: HTMLElement) => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      this.open = false;
      root.querySelector('button')?.focus();
    };
    const onClick = (event: MouseEvent) => {
      if (!root.contains(event.target as Node)) this.open = false;
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  });

  @action toggle() {
    this.open = !this.open;
  }

  @action close() {
    this.open = false;
  }

  @action suggest() {
    this.open = false;
    this.palette.openCommand('app.suggest');
  }

  @action switchTheme() {
    this.open = false;
    this.theme.toggle();
  }

  <template>
    <div class="site-menu" data-testid="site-menu" {{this.dismiss}}>
      <button
        class="theme-btn menu-btn"
        type="button"
        aria-label="Menu"
        aria-expanded={{if this.open "true" "false"}}
        aria-controls="site-menu-list"
        {{on "click" this.toggle}}
      ><Glyph @name="menu" /></button>
      {{#if this.open}}
        <div class="site-menu-list" id="site-menu-list">
          <LinkTo
            data-testid="site-menu-item"
            @route="index"
            {{on "click" this.close}}
          >Tour</LinkTo>
          <LinkTo
            data-testid="site-menu-item"
            @route="about"
            {{on "click" this.close}}
          >About</LinkTo>
          <button
            type="button"
            data-testid="site-menu-item"
            {{on "click" this.suggest}}
          >Suggest a cafe</button>
          <a
            href="https://www.instagram.com/joegaudet/"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="site-menu-item"
            {{on "click" this.close}}
          >Instagram ↗</a>
          <button
            type="button"
            data-testid="site-menu-item"
            {{on "click" this.switchTheme}}
          >{{this.themeItem}}</button>
        </div>
      {{/if}}
    </div>
  </template>
}
