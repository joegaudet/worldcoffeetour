import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { concat, fn } from '@ember/helper';
import { LinkTo } from '@ember/routing';
import { htmlSafe } from '@ember/template';
import { modifier } from 'ember-modifier';
import type TourService from 'worldcoffeetour/services/tour';
import type StageService from 'worldcoffeetour/services/stage';
import { countOf } from 'worldcoffeetour/utils/format';
import type { Stop } from 'worldcoffeetour/utils/tour';

type Mode = 'regions' | 'timeline';
const MODE_KEY = 'wct-dock-mode';
/** The width kept for the "+N" chip when the places do not fit. */
const MORE_WIDTH = 52;

interface Place {
  route: string;
  models: string[];
  name: string;
  count: number;
  current: boolean;
}

/** One month of the timeline: a mark when it has stops, else a dot. */
interface Month {
  /** YYYY-MM. */
  key: string;
  /** "January 2024". */
  name: string;
  /** The stops of the month, oldest first. */
  stops: Stop[];
  /** The year, on the first month of each year. */
  year: string | null;
  /** On the first month after whole years with no stop: "8 yrs". */
  gap: string | null;
  /** The mark's height: 0 for 1 stop, 1 for the busiest month. */
  style: ReturnType<typeof htmlSafe>;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const monthKey = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, '0')}`;

/**
 * The months of the timeline. Each run of years in a row is continuous from its first stop's
 * month to its last; whole years with no stop between two runs are one gap.
 */
export function monthsOf(timeline: Stop[]): Month[] {
  const byMonth = new Map<string, Stop[]>();
  for (const stop of timeline) {
    const key = stop.visited.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), stop]);
  }
  const keys = [...byMonth.keys()].sort();
  const max = Math.max(1, ...[...byMonth.values()].map((s) => s.length));
  const months: Month[] = [];
  let i = 0;
  while (i < keys.length) {
    // One run: the next key is in the same year or the year after.
    let j = i;
    while (
      j + 1 < keys.length &&
      Number(keys[j + 1]!.slice(0, 4)) - Number(keys[j]!.slice(0, 4)) <= 1
    )
      j++;
    let year = Number(keys[i]!.slice(0, 4));
    let month = Number(keys[i]!.slice(5));
    const last = keys[j]!;
    const before = months.at(-1)?.key;
    const gapYears = before ? year - Number(before.slice(0, 4)) - 1 : 0;
    for (let first = true; ; first = false) {
      const key = monthKey(year, month);
      const stops = byMonth.get(key) ?? [];
      months.push({
        key,
        name: `${MONTH_NAMES[month - 1]} ${year}`,
        stops,
        year: first || month === 1 ? String(year) : null,
        gap:
          first && gapYears > 0
            ? `${gapYears} ${gapYears === 1 ? 'yr' : 'yrs'}`
            : null,
        style: htmlSafe(
          `--fill: ${max > 1 ? (stops.length - 1) / (max - 1) : 0}`,
        ),
      });
      if (key === last) break;
      month = month === 12 ? 1 : month + 1;
      if (month === 1) year++;
    }
    i = j + 1;
  }
  return months;
}

const count = (n: number) => countOf(n, 'stop');

const eq = (a: unknown, b: unknown) => a === b;

/**
 * The bottom bar of the globe. Regions: the continents, then the cities of the region in view.
 * Timeline: a histogram by month. A month with stops is a mark as tall as its count, a month
 * without is a dot; the month in view is marked, and a mark goes to a stop of its month (the
 * page in view decides how: StageService.pick).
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

  /** The places of the strip: the regions, or the region in view and its cities. */
  get places(): Place[] {
    const { region } = this;
    const { cityId } = this.stage.place;
    if (region)
      return [
        {
          route: 'region',
          models: [region.id],
          name: region.name,
          count: region.stops.length,
          current: !cityId,
        },
        ...region.cities.map((c) => ({
          route: 'city',
          models: [c.id],
          name: c.city,
          count: c.stops.length,
          current: c.id === cityId,
        })),
      ];
    return [
      {
        route: 'index',
        models: [],
        name: 'Everywhere',
        count: this.tour.tour.stops.length,
        current: true,
      },
      ...this.tour.tour.regions.map((r) => ({
        route: 'region',
        models: [r.id],
        name: r.name,
        count: r.stops.length,
        current: false,
      })),
    ];
  }

  /** The places that do not fit in the strip: a "+N" chip opens a sheet with all of them. */
  @tracked hiddenPlaces = 0;
  /** The "+N" chip shows; on a phone in a region it also holds the way back to all regions. */
  @tracked moreShown = false;
  @tracked sheetOpen = false;

  /** Shows the chips that fit, and hides the rest whole (no chip is cut in half). */
  fit = modifier((strip: HTMLElement) => {
    const measure = () => {
      const chips = [
        ...strip.querySelectorAll<HTMLElement>('.dock-chip:not(.dock-more)'),
      ];
      for (const chip of chips) chip.hidden = false;
      const gap = parseFloat(getComputedStyle(strip).columnGap) || 0;
      const widths = chips.map((chip) => chip.offsetWidth + gap);
      const all = widths.reduce((sum, w) => sum + w, 0);
      let hidden = 0;
      if (all > strip.clientWidth) {
        let used = 0;
        chips.forEach((chip, i) => {
          used += widths[i]!;
          if (used > strip.clientWidth - MORE_WIDTH) {
            chip.hidden = true;
            hidden++;
          }
        });
      }
      // After this render: the count is read by the template that this modifier belongs to.
      // On a phone the "←" chip is hidden (app.css), so the sheet is the way back.
      const back = strip.querySelector<HTMLElement>('.dock-back');
      const shown = hidden > 0 || (back !== null && back.offsetWidth === 0);
      requestAnimationFrame(() => {
        if (this.hiddenPlaces !== hidden) this.hiddenPlaces = hidden;
        if (this.moreShown !== shown) this.moreShown = shown;
      });
    };
    measure();
    // Again when the strip changes size, or its chips change (another region in view).
    // The next frame: measuring changes the size, which inside the callback is a loop error.
    const resize = new ResizeObserver(() => requestAnimationFrame(measure));
    resize.observe(strip);
    const chips = new MutationObserver(measure);
    chips.observe(strip, { childList: true });
    return () => {
      resize.disconnect();
      chips.disconnect();
    };
  });

  /** The sheet is a modal dialog: Escape and a tap on the backdrop close it. */
  sheet = modifier((dialog: HTMLDialogElement) => {
    dialog.showModal();
    const onClose = () => (this.sheetOpen = false);
    const onClick = (event: MouseEvent) => {
      if (event.target === dialog) dialog.close();
    };
    dialog.addEventListener('close', onClose);
    dialog.addEventListener('click', onClick);
    return () => {
      dialog.removeEventListener('close', onClose);
      dialog.removeEventListener('click', onClick);
    };
  });

  @action openSheet() {
    this.sheetOpen = true;
  }

  @action closeSheet() {
    this.sheetOpen = false;
  }

  get months(): Month[] {
    return monthsOf(this.tour.tour.timeline);
  }

  /** The month under the pointer or the focus: the label above the dock names it. */
  @tracked hovered: Month | null = null;

  get readout() {
    const month = this.hovered;
    if (!month) return null;
    const cities = [...new Set(month.stops.map((s) => s.city))].slice(0, 3);
    return {
      title: `${month.name} · ${count(month.stops.length)}`,
      cities: cities.join(', '),
    };
  }

  @action hover(month: Month | null) {
    this.hovered = month;
  }

  /** The first stop of the month; on the month in view, its next stop (round to the first). */
  @action pickMonth(month: Month) {
    const at = month.stops.findIndex((s) => s.slug === this.stage.current);
    this.stage.pick(month.stops[(at + 1) % month.stops.length]!);
  }

  hasCurrent = (month: Month) =>
    month.stops.some((s) => s.slug === this.stage.current);
  hasSet = (month: Month) => month.stops.some((s) => this.inSet(s.slug));
  countOf = (month: Month) => count(month.stops.length);

  inSet = (slug: string) => Boolean(this.stage.focus?.has(slug));

  @action setMode(mode: Mode) {
    this.mode = mode;
    localStorage.setItem(MODE_KEY, mode);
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
          {{this.fit}}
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
          {{#if this.moreShown}}
            <button
              type="button"
              class="dock-chip dock-more"
              aria-label={{if
                this.hiddenPlaces
                (concat this.hiddenPlaces " more places")
                "All places"
              }}
              aria-haspopup="dialog"
              {{on "click" this.openSheet}}
            >{{if
                this.hiddenPlaces
                (concat "+" this.hiddenPlaces)
                "⋯"
              }}</button>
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
          {{#each this.months as |month|}}
            {{#if month.year}}<span
                class="dock-year"
                data-testid="dock-year"
                aria-hidden="true"
              >{{month.year}}</span>{{/if}}
            {{#if month.gap}}<span
                class="dock-gap"
                data-testid="dock-gap"
                aria-hidden="true"
              >··· {{month.gap}} ···</span>{{/if}}
            {{#if month.stops.length}}
              <button
                type="button"
                class="dock-month {{if (this.hasSet month) 'in-set'}}"
                data-month={{month.key}}
                aria-current={{if (this.hasCurrent month) "true"}}
                style={{month.style}}
                {{on "click" (fn this.pickMonth month)}}
                {{on "mouseenter" (fn this.hover month)}}
                {{on "mouseleave" (fn this.hover null)}}
                {{on "focus" (fn this.hover month)}}
                {{on "blur" (fn this.hover null)}}
              ><span class="sr-only">{{month.name}},
                  {{this.countOf month}}</span></button>
            {{else}}
              <span
                class="dock-dot"
                data-testid="dock-dot"
                title="{{month.name}}"
                aria-hidden="true"
              ></span>
            {{/if}}
          {{/each}}
        </div>
      </div>
      {{#if this.readout}}
        <div class="dock-readout" data-testid="dock-readout" aria-hidden="true">
          <b class="dock-readout-title">{{this.readout.title}}</b>
          <span class="dock-readout-cities">{{this.readout.cities}}</span>
        </div>
      {{/if}}
      {{#if this.sheetOpen}}
        <dialog
          class="places-sheet"
          aria-labelledby="places-sheet-h"
          {{this.sheet}}
        >
          <h2 class="display" id="places-sheet-h">{{if
              this.region
              this.region.name
              "All"
            }}
            places</h2>
          <div class="places-sheet-list">
            {{#if this.region}}
              <LinkTo
                @route="index"
                class="dock-chip"
                {{on "click" this.closeSheet}}
              >← All regions</LinkTo>
            {{/if}}
            {{#each this.places as |place|}}
              <LinkTo
                @route={{place.route}}
                @models={{place.models}}
                class="dock-chip"
                aria-current={{if place.current "true"}}
                {{on "click" this.closeSheet}}
              >{{place.name}} <span>{{place.count}}</span></LinkTo>
            {{/each}}
          </div>
        </dialog>
      {{/if}}
    </nav>
  </template>
}
