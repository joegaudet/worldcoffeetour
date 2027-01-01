import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { Button, Icon } from '@ember-joinery/ember';
import type { CafeSummary } from '../server/posts-store';
import { Pencil, Plus, X } from './icons';

interface Signature {
  Args: {
    cafe: CafeSummary | null;
    onSearch: (q: string) => Promise<CafeSummary[]>;
    /** Gives the post this cafe, or none. */
    onPick: (id: string | null) => Promise<void>;
    /** Makes a cafe with this name and gives it to the post. */
    onNew: (name: string) => Promise<void>;
  };
}

const labelOf = (c: CafeSummary) => (c.city ? `${c.name}, ${c.city}` : c.name);

/** The cafe of a post, in the side panel of the post page: find, change, add or remove it. */
export default class CafePicker extends Component<Signature> {
  @tracked q = '';
  @tracked found: CafeSummary[] = [];
  #last = 0;

  get name(): string {
    return this.q.trim();
  }

  search = async (event: Event) => {
    this.q = (event.target as HTMLInputElement).value;
    const ask = ++this.#last;
    const found = this.name ? await this.args.onSearch(this.name) : [];
    // A slow answer to an older search does not replace a newer one.
    if (ask === this.#last) this.found = found;
  };

  #clear() {
    this.#last++;
    this.q = '';
    this.found = [];
  }

  pick = async (id: string | null) => {
    await this.args.onPick(id);
    this.#clear();
  };

  make = async () => {
    await this.args.onNew(this.name);
    this.#clear();
  };

  <template>
    <section class="cafe-picker" data-testid="cafe-picker">
      <h2>Cafe</h2>
      {{#if @cafe}}
        <p><strong data-testid="cafe-current">{{@cafe.name}}</strong></p>
        {{#if @cafe.city}}
          <p class="muted">{{@cafe.city}}, {{@cafe.country}}</p>
        {{/if}}
        {{#unless @cafe.pinned}}
          <p class="muted">The cafe needs a pin, a city, a country and a
            continent.</p>
        {{/unless}}
        <p class="cafe-picker-links">
          <LinkTo @route="studio.cafe" @model={{@cafe.id}}><Icon
              @icon={{Pencil}}
            />Edit the cafe</LinkTo>
          <Button
            @variant="ghost"
            type="button"
            {{on "click" (fn this.pick null)}}
          ><Icon @icon={{X}} />Remove the cafe</Button>
        </p>
      {{else}}
        <p class="muted">No cafe yet.</p>
      {{/if}}
      <input
        type="search"
        class="cafe-picker-search"
        aria-label="Find a cafe"
        placeholder="Find or add a cafe"
        value={{this.q}}
        {{on "input" this.search}}
      />
      <ul class="cafe-picker-results" data-testid="cafe-results">
        {{#each this.found as |c|}}
          <li><button type="button" {{on "click" (fn this.pick c.id)}}>{{labelOf
                c
              }}</button></li>
        {{/each}}
      </ul>
      {{#if this.name}}
        <Button @variant="outline" type="button" {{on "click" this.make}}><Icon
            @icon={{Plus}}
          />New cafe “{{this.name}}”</Button>
      {{/if}}
    </section>
  </template>
}
