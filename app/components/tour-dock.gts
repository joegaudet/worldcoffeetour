import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { fn } from '@ember/helper';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import type TourService from 'worldcoffeetour/services/tour';
import type StageService from 'worldcoffeetour/services/stage';
import type { Stop } from 'worldcoffeetour/utils/tour';
import { stampDate } from 'worldcoffeetour/utils/format';

type Mode = 'regions' | 'timeline';
const MODE_KEY = 'wct-dock-mode';

interface Tick {
  stop: Stop;
  /** The year, on the first stop of each year. */
  year: string | null;
}

const eq = (a: unknown, b: unknown) => a === b;

/**
 * The bottom bar of the globe. Regions: the continents, then the cities of the region in view.
 * Timeline: one mark for each stop, by year; the stop in view is marked, and a mark goes to its
 * stop (the page in view decides how: StageService.pick).
 */
export default class TourDock extends Component {
  @service declare tour: TourService;
  @service declare stage: StageService;
  // The server always renders Regions; the saved mode applies after the browser takes over.
  @tracked mode: Mode = 'regions';

  restore = modifier(() => {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === 'timeline') this.mode = saved;
  });

  /** Keeps the marked tick in view in the strip. */
  follow = modifier((strip: HTMLElement, [current]: [string | null]) => {
    if (current)
      strip
        .querySelector('[aria-current]')
        ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  });

  get region() {
    return (
      this.tour.tour.regions.find((r) => r.id === this.stage.place.regionId) ??
      null
    );
  }

  get ticks(): Tick[] {
    let year = '';
    return this.tour.tour.timeline.map((stop) => {
      const y = stop.visited.slice(0, 4);
      const tick = { stop, year: y !== year ? y : null };
      year = y;
      return tick;
    });
  }

  isCurrent = (slug: string) => this.stage.current === slug;
  inSet = (slug: string) => Boolean(this.stage.focus?.has(slug));

  @action setMode(mode: Mode) {
    this.mode = mode;
    localStorage.setItem(MODE_KEY, mode);
  }

  @action pick(stop: Stop) {
    this.stage.pick(stop);
  }

  <template>
    <nav
      class="dock"
      aria-label="Browse the tour"
      data-dock-mode={{this.mode}}
      {{this.restore}}
    >
      <div class="dock-modes" role="group" aria-label="Browse by">
        <button
          type="button"
          data-mode="regions"
          aria-pressed="{{eq this.mode 'regions'}}"
          {{on "click" (fn this.setMode "regions")}}
        >Regions</button>
        <button
          type="button"
          data-mode="timeline"
          aria-pressed="{{eq this.mode 'timeline'}}"
          {{on "click" (fn this.setMode "timeline")}}
        >Timeline</button>
      </div>
      {{! Both strips stay in the page and crossfade; the hidden one is inert. }}
      <div class="dock-stage">
        <div
          class="dock-strip dock-regions
            {{unless (eq this.mode 'regions') 'is-off'}}"
          role="group"
          aria-label="Places"
          data-testid="dock-regions"
          inert={{unless (eq this.mode "regions") true}}
        >
          {{#if this.region}}
            <LinkTo
              @route="index"
              class="dock-chip dock-back"
              aria-label="All regions"
            >←</LinkTo>
            <LinkTo
              @route="region"
              @model={{this.region.id}}
              class="dock-chip"
              aria-current={{if this.stage.place.cityId undefined "true"}}
            >{{this.region.name}}
              <span>{{this.region.stops.length}}</span></LinkTo>
            {{#each this.region.cities as |city|}}
              <LinkTo
                @route="city"
                @model={{city.id}}
                class="dock-chip"
                aria-current={{if (eq city.id this.stage.place.cityId) "true"}}
              >{{city.city}} <span>{{city.stops.length}}</span></LinkTo>
            {{/each}}
          {{else}}
            <LinkTo
              @route="index"
              class="dock-chip"
              aria-current="true"
            >Everywhere <span>{{this.tour.tour.stops.length}}</span></LinkTo>
            {{#each this.tour.tour.regions as |region|}}
              <LinkTo
                @route="region"
                @model={{region.id}}
                class="dock-chip"
              >{{region.name}} <span>{{region.stops.length}}</span></LinkTo>
            {{/each}}
          {{/if}}
        </div>
        <div
          class="dock-strip dock-timeline
            {{if this.stage.focus 'has-set'}}
            {{unless (eq this.mode 'timeline') 'is-off'}}"
          role="group"
          aria-label="Stops by date"
          data-testid="dock-timeline"
          inert={{unless (eq this.mode "timeline") true}}
          {{this.follow this.stage.current}}
        >
          {{#each this.ticks as |tick|}}
            {{#if tick.year}}<span
                class="dock-year"
                data-testid="dock-year"
                aria-hidden="true"
              >{{tick.year}}</span>{{/if}}
            <button
              type="button"
              class="dock-tick {{if (this.inSet tick.stop.slug) 'in-set'}}"
              data-slug={{tick.stop.slug}}
              aria-current={{if (this.isCurrent tick.stop.slug) "true"}}
              title="{{tick.stop.title}} · {{tick.stop.city}} · {{stampDate
                tick.stop.visited
              }}"
              {{on "click" (fn this.pick tick.stop)}}
            ><span class="sr-only">{{tick.stop.title}},
                {{tick.stop.city}},
                {{stampDate tick.stop.visited}}</span></button>
          {{/each}}
        </div>
      </div>
    </nav>
  </template>
}
