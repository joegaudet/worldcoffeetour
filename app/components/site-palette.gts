import Component from '@glimmer/component';
import { service } from '@ember/service';
import { modifier } from 'ember-modifier';
import { CommandPalette, type PaletteMachine } from '@scribe-ts/palette';
import type Owner from '@ember/owner';
import type PaletteService from 'worldcoffeetour/services/palette';

/** The Scribe palette of the site. "/" opens it too, outside a text field. */
export default class SitePalette extends Component {
  @service declare palette: PaletteService;

  machine: PaletteMachine;

  // ClientOnly renders this in the browser only, so the machine (localStorage) starts here.
  constructor(owner: Owner, args: object) {
    super(owner, args);
    this.machine = this.palette.install();
  }

  /** A step of a command asks for its own value, and does not search the tour. */
  get placeholder(): string {
    return this.machine.step?.title ?? 'Search cafes, cities, notes…';
  }

  slash = modifier(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as Element | null)?.closest?.(
        'input, textarea, [contenteditable]',
      );
      if (event.key === '/' && !typing && !this.machine.isOpen) {
        event.preventDefault();
        this.palette.open();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  <template>
    <div class="site-palette" {{this.slash}}>
      <CommandPalette
        @palette={{this.machine}}
        @label="Search the tour and run commands"
        @placeholder={{this.placeholder}}
      />
    </div>
  </template>
}
