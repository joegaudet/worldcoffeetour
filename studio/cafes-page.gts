import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { Page, ToggleGroup } from '@ember-joinery/ember';
import { LatticeGrid } from '@ember-lattice/ember';
import type { CafeSummary } from '../server/posts-store';

type Filter = 'all' | 'pinned' | 'unpinned';

const idOf = (cafe: CafeSummary) => cafe.id;
const placeOf = (cafe: CafeSummary) =>
  cafe.city
    ? [cafe.city, cafe.country].filter(Boolean).join(', ')
    : 'No place yet';
const globeOf = (cafe: CafeSummary) =>
  cafe.pinned ? 'On the globe' : 'No pin';

/** The cafes of the tour, with a filter by pin and a search by name or city. */
export default class CafesPage extends Component<{
  Args: { cafes: CafeSummary[] };
}> {
  @tracked filter: Filter = 'all';
  @tracked words = '';

  get filters() {
    const { cafes } = this.args;
    const pinned = cafes.filter((c) => c.pinned).length;
    return [
      { value: 'all', label: 'All', count: cafes.length },
      { value: 'pinned', label: 'On the globe', count: pinned },
      { value: 'unpinned', label: 'No pin', count: cafes.length - pinned },
    ];
  }

  get shown() {
    const words = this.words.trim().toLowerCase();
    return this.args.cafes.filter(
      (c) =>
        (this.filter === 'all' || c.pinned === (this.filter === 'pinned')) &&
        (!words ||
          [c.name, c.city ?? '', c.country ?? ''].some((t) =>
            t.toLowerCase().includes(words),
          )),
    );
  }

  pick = (value: string) => {
    if (value === 'all' || value === 'pinned' || value === 'unpinned')
      this.filter = value;
  };

  search = (event: Event) =>
    (this.words = (event.target as HTMLInputElement).value);

  <template>
    <Page
      class="studio-page studio-list-page"
      data-testid="studio-cafes"
      as |page|
    >
      <page.Header>
        <page.Title>Cafes</page.Title>
        <page.Description>A cafe is on the globe when it has a pin, a city, a
          country and a continent.</page.Description>
      </page.Header>
      <page.Body class="studio-list-body">
        <div class="studio-toolbar">
          <input
            class="studio-search"
            type="search"
            aria-label="Search cafes"
            placeholder="Search cafes, cities, countries"
            value={{this.words}}
            {{on "input" this.search}}
          />
          <ToggleGroup
            @spacing={{0}}
            @type="single"
            @variant="outline"
            @value={{this.filter}}
            @onValueChange={{this.pick}}
            aria-label="Pin"
            data-testid="studio-cafe-filter"
            as |g|
          >
            {{#each this.filters as |f|}}
              <g.Item @value={{f.value}}>{{f.label}}
                <span class="muted">{{f.count}}</span></g.Item>
            {{/each}}
          </ToggleGroup>
        </div>
        <div class="studio-grid">
          <LatticeGrid
            @data={{this.shown}}
            @label="Cafes"
            @getRowId={{idOf}}
            @rowHeight={{48}}
            as |g|
          >
            <g.Column
              @id="name"
              @label="Name"
              @field="name"
              @flex={{2}}
              @minSize={{220}}
              @pinned="start"
            >
              <:cell as |c|>
                <LinkTo
                  @route="studio.cafe"
                  @model={{c.data.id}}
                >{{c.data.name}}</LinkTo>
              </:cell>
            </g.Column>
            <g.Column
              @id="place"
              @label="Place"
              @value={{placeOf}}
              @flex={{1}}
              @minSize={{180}}
            />
            <g.Column
              @id="globe"
              @label="Globe"
              @value={{globeOf}}
              @size={{140}}
            />
          </LatticeGrid>
        </div>
      </page.Body>
    </Page>
  </template>
}
