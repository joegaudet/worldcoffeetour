import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import type RouterService from '@ember/routing/router-service';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type StageService from 'worldcoffeetour/services/stage';
import type { Stop } from 'worldcoffeetour/utils/tour';
import { nearest } from 'worldcoffeetour/utils/geo';
import HostCard from './host-card';
import Rolodex from './rolodex';
import { countOf, STACKED } from 'worldcoffeetour/utils/format';

export interface GlobeSet {
  title: string;
  kicker: string;
  /** The stops in visit order (oldest first). */
  stops: Stop[];
  /** True for the whole tour; false for a region, a city or a trip. */
  whole: boolean;
}

interface Signature {
  Args: {
    set: GlobeSet;
    /** The slug in the URL (?at=), to start at that stop. */
    at: string | null;
    onAt: (slug: string | null) => void;
  };
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = () => matchMedia(STACKED).matches;
/**
 * The free space for the globe, from the page itself: below the intro and above the deck when
 * they stack (a phone held upright), else right of the deck column.
 */
const pad = () => {
  const intro = document.querySelector('.globe-intro')?.getBoundingClientRect();
  const deck = document.querySelector('.rolodex')?.getBoundingClientRect();
  const fit = (n: number | undefined) => Math.max(0, Math.round(n ?? 0));
  if (matchMedia(STACKED).matches)
    return {
      top: fit(intro?.bottom),
      bottom: fit(deck ? innerHeight - deck.top : innerHeight * 0.4),
      left: 0,
      right: 0,
    };
  const column = Math.max(intro?.right ?? 0, deck?.right ?? 0);
  return { top: 0, bottom: 0, left: fit(column + 16), right: 0 };
};

/** The turning card flies to the edge of the stop sheet: the right pane, or the bottom on a phone. */
async function turnAway(card: HTMLElement) {
  const from = card.getBoundingClientRect();
  const ghost = card.cloneNode(true) as HTMLElement;
  card.classList.add('is-turning');
  ghost.classList.add('rolodex-ghost');
  Object.assign(ghost.style, {
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    transform: 'none',
  });
  document.body.append(ghost);
  const to = mobile()
    ? { x: innerWidth / 2 - from.width / 2, y: innerHeight * 0.45 }
    : {
        x: innerWidth - Math.min(innerWidth * 0.55, 752) - from.width / 2,
        y: innerHeight / 2 - from.height / 2,
      };
  const spin = mobile() ? 'rotateX(90deg)' : 'rotateY(-90deg)';
  await ghost.animate(
    [
      { transform: 'perspective(1200px) none' },
      {
        transform: `perspective(1200px) translate(${to.x - from.left}px, ${to.y - from.top}px) ${spin} scale(1.1)`,
      },
    ],
    {
      duration: 420,
      easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
      fill: 'forwards',
    },
  ).finished;
  // The sheet takes over from here (its turn-in animation); the ghost goes on the next frame.
  requestAnimationFrame(() => ghost.remove());
}

/**
 * The tour on the globe, as a rolodex of stops. Each flip turns the globe to the stop; the
 * timeline and the URL (?at=) keep the place. J and K flip, as do the wheel and a swipe on the
 * deck. A drag or a zoom of the globe turns the deck to the stop nearest the middle. A tap on
 * the front card turns it over into the stop sheet.
 */
export default class GlobeSteps extends Component<Signature> {
  @service declare stage: StageService;
  @service declare router: RouterService;
  // The server and the first render in the browser agree: the start comes from ?at= only.
  @tracked index = this.args.at
    ? this.args.set.stops.findIndex((s) => s.slug === this.args.at)
    : -1;

  get stop(): Stop | null {
    return this.args.set.stops[this.index] ?? null;
  }

  watch = modifier(() => {
    const { stage } = this;
    stage.focus = this.args.set.whole
      ? null
      : new Set(this.args.set.stops.map((s) => s.slug));
    stage.onPick = (stop) => {
      const i = this.args.set.stops.indexOf(stop);
      if (i >= 0) this.show(i);
      else
        void this.router.transitionTo('index', {
          queryParams: { at: stop.slug },
        });
    };
    stage.onSettle = (map) => this.follow(map);
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.target as Element | null)?.closest?.(
          'input, textarea, [role="dialog"]',
        )
      )
        return;
      const step = { j: 1, k: -1, ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      this.show(
        Math.max(
          0,
          Math.min(this.args.set.stops.length - 1, this.index + step),
        ),
      );
    };
    document.addEventListener('keydown', onKey);
    this.fly(null);
    return () => {
      document.removeEventListener('keydown', onKey);
      stage.onPick = null;
      stage.onSettle = null;
      stage.focus = null;
    };
  });

  /** Shows the stop at i: the deck, the globe and the URL. */
  show = (i: number) => {
    if (i === this.index) return;
    const previous = this.stop;
    this.index = i;
    this.fly(previous);
  };

  fly(previous: Stop | null) {
    const stop = this.stop;
    if (stop) this.stage.showStop(stop, previous, pad());
    else if (this.args.set.whole) this.stage.showWorld(pad());
    else this.stage.showSet(this.args.set.stops, pad());
    this.args.onAt(stop?.slug ?? null);
  }

  /** After a drag or a zoom: the deck turns to the stop nearest the middle, with no flight. */
  follow(map: MapLibreMap) {
    const center = map.getCenter();
    const middle = map.project(center);
    const hit = nearest(
      this.args.set.stops,
      [center.lng, center.lat],
      (lngLat) => map.project(lngLat),
      middle,
    );
    if (!hit) return;
    const i = this.args.set.stops.indexOf(hit);
    if (i === this.index) return;
    this.index = i;
    this.stage.current = hit.slug;
    this.stage.place = { regionId: hit.regionId, cityId: hit.cityId };
    this.args.onAt(hit.slug);
  }

  /** A tap on the front card: it turns over into the stop sheet. */
  open = async (stop: Stop, card: HTMLElement) => {
    if (!reduced()) {
      this.stage.turn = true;
      await turnAway(card);
    }
    await this.router.transitionTo('coffee', stop.slug);
  };

  <template>
    <div class="globe-deck {{if this.stop 'is-started'}}" {{this.watch}}>
      <section class="globe-intro">
        <span class="kicker">{{@set.kicker}}</span>
        <h1 class="display">{{@set.title}}</h1>
        <p class="muted">{{countOf @set.stops.length "stop"}}.
          <span class="for-mouse">Scroll or press
            <kbd>J</kbd>
            and
            <kbd>K</kbd>
            to flip the cards.</span>
          <span class="for-touch">Swipe the cards to go from stop to stop.</span>
          Drag the globe to look around.</p>
        {{#if @set.whole}}<HostCard />{{/if}}
        {{#unless @set.whole}}<LinkTo @route="index" class="btn small">← The
            whole tour</LinkTo>{{/unless}}
      </section>
      <Rolodex
        @stops={{@set.stops}}
        @index={{this.index}}
        @onIndex={{this.show}}
        @onOpen={{this.open}}
      />
    </div>
  </template>
}
