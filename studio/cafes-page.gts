import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import type Owner from '@ember/owner';
import { registerDestructor } from '@ember/destroyable';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { Icon, Page, ToggleGroup } from '@ember-joinery/ember';
import { ChevronRight, MapPin } from './icons';
import { LatticeGrid } from '@ember-lattice/ember';
import type { CafeSummary } from '../server/posts-store';

type Filter = 'all' | 'pinned' | 'unpinned';

interface Signature {
  Args: {
    cafes: CafeSummary[];
    /** Groups by place (a phone) or the table. Default: groups on a screen 640 px wide or less. */
    layout?: 'groups' | 'table';
    /** The cafe that shows beside the list (the open iPhone Duo): its row is marked. */
    selected?: string;
  };
}

/** One group of the cafes: a place, or the cafes that are not on the globe. */
interface Group {
  key: string;
  title: string;
  /** The cafes that are not on the globe yet: the group is first, and marked. */
  fix: boolean;
  count: number;
  cafes: CafeSummary[];
  /** How many cafes of the group do not show: "Show all" shows them. */
  hidden: number;
}

const NARROW = '(max-width: 640px)';
const TO_FIX = 'to-fix';
/** The cafes of "To fix" that show before "Show all". */
const FIRST = 5;
const isCafe = (id: string, selected?: string) => id === selected;

const idOf = (cafe: CafeSummary) => cafe.id;
const placeOf = (cafe: CafeSummary) =>
  cafe.city
    ? [cafe.city, cafe.country].filter(Boolean).join(', ')
    : 'No place yet';
const globeOf = (cafe: CafeSummary) =>
  cafe.pinned ? 'On the globe' : 'No pin';

/** The cafes of the tour, with a filter by pin and a search by name or city. */
export default class CafesPage extends Component<Signature> {
  @tracked filter: Filter = 'all';
  @tracked words = '';
  @tracked narrow = false;
  /** "To fix" shows all its cafes, after "Show all". */
  @tracked allToFix = false;

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    if (typeof matchMedia === 'undefined') return;
    const query = matchMedia(NARROW);
    this.narrow = query.matches;
    const change = (event: MediaQueryListEvent) =>
      (this.narrow = event.matches);
    query.addEventListener('change', change);
    registerDestructor(this, () => query.removeEventListener('change', change));
  }

  get asGroups(): boolean {
    return (
      (this.args.layout ?? (this.narrow ? 'groups' : 'table')) === 'groups'
    );
  }

  /**
   * The cafes in groups: first the cafes that are not on the globe, then one group for each
   * place, by the name of the place. A search shows all the cafes that it finds.
   */
  get groups(): Group[] {
    const places = new Map<string, CafeSummary[]>();
    const toFix: CafeSummary[] = [];
    for (const cafe of this.shown) {
      if (!cafe.pinned) {
        toFix.push(cafe);
        continue;
      }
      const place = placeOf(cafe);
      places.set(place, [...(places.get(place) ?? []), cafe]);
    }
    const all = this.allToFix || Boolean(this.words.trim());
    const first = all ? toFix : toFix.slice(0, FIRST);
    return [
      ...(toFix.length
        ? [
            {
              key: TO_FIX,
              title: 'To fix',
              fix: true,
              count: toFix.length,
              cafes: first,
              hidden: toFix.length - first.length,
            },
          ]
        : []),
      ...[...places.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([title, cafes]) => ({
          key: title,
          title,
          fix: false,
          count: cafes.length,
          cafes,
          hidden: 0,
        })),
    ];
  }

  showAllToFix = () => (this.allToFix = true);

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
      class="studio-page studio-list-page studio-cafes-page"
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
        {{#if this.asGroups}}
          <div class="studio-groups" data-testid="studio-cafe-groups">
            {{#each this.groups key="key" as |group|}}
              <section
                class="studio-group {{if group.fix 'is-fix'}}"
                aria-label={{group.title}}
              >
                {{! The header stays at the top of the screen while its group is there. }}
                <h2 class="studio-group-head" data-testid="studio-group-head">
                  <span>{{group.title}}</span>
                  <span class="studio-group-count">{{group.count}}</span>
                </h2>
                <ul class="studio-group-rows">
                  {{#each group.cafes key="id" as |cafe|}}
                    <li>
                      <LinkTo
                        @route="studio.cafe"
                        @model={{cafe.id}}
                        class="studio-group-row"
                        aria-current={{if (isCafe cafe.id @selected) "true"}}
                      >
                        <Icon @icon={{MapPin}} />
                        <span class="studio-group-name">{{cafe.name}}</span>
                        <Icon @icon={{ChevronRight}} class="studio-group-go" />
                      </LinkTo>
                    </li>
                  {{/each}}
                  {{#if group.hidden}}
                    <li>
                      <button
                        type="button"
                        class="studio-group-row is-more"
                        {{on "click" this.showAllToFix}}
                      >Show all {{group.count}}</button>
                    </li>
                  {{/if}}
                </ul>
              </section>
            {{/each}}
          </div>
        {{else}}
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
        {{/if}}
      </page.Body>
    </Page>
  </template>
}
