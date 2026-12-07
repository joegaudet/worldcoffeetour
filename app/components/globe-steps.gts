import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import type RouterService from '@ember/routing/router-service';
import type StageService from 'worldcoffeetour/services/stage';
import type { Stop } from 'worldcoffeetour/utils/tour';
import NowCard from './now-card';
import HostCard from './host-card';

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
const mobile = () => matchMedia('(width <= 768px)').matches;
const pad = () =>
  mobile()
    ? { top: 0, bottom: innerHeight * 0.35, left: 0, right: 0 }
    : { top: 0, bottom: 0, left: Math.min(innerWidth * 0.3, 420), right: 0 };

/**
 * The tour as a flight, one stop at a time. Each scroll step turns the globe to the next cafe;
 * the now card and the timeline show where you are, and the URL keeps the place (?at=).
 * J and K step. A timeline mark of a stop in the set scrolls to its step.
 */
export default class GlobeSteps extends Component<Signature> {
  @service declare stage: StageService;
  @service declare router: RouterService;
  @tracked index = -1;

  get stop(): Stop | null {
    return this.args.set.stops[this.index] ?? null;
  }

  watch = modifier((element: HTMLElement) => {
    const { stage } = this;
    stage.focus = this.args.set.whole
      ? null
      : new Set(this.args.set.stops.map((s) => s.slug));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting)
            this.show(Number((e.target as HTMLElement).dataset['i']));
      },
      { rootMargin: '-50% 0px -49% 0px' },
    );
    for (const step of element.querySelectorAll('.globe-step'))
      observer.observe(step);
    stage.onPick = (stop) => {
      const i = this.args.set.stops.indexOf(stop);
      if (i >= 0) this.scrollTo(i);
      else
        void this.router.transitionTo('index', {
          queryParams: { at: stop.slug },
        });
    };
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.target as Element | null)?.closest?.(
          'input, textarea, [role="dialog"]',
        ) ||
        !['j', 'k'].includes(event.key)
      )
        return;
      this.scrollTo(
        Math.max(
          -1,
          Math.min(
            this.args.set.stops.length - 1,
            this.index + (event.key === 'j' ? 1 : -1),
          ),
        ),
      );
    };
    document.addEventListener('keydown', onKey);
    // A URL with ?at= starts at that stop.
    const start = this.args.at
      ? this.args.set.stops.findIndex((s) => s.slug === this.args.at)
      : -1;
    if (start >= 0) requestAnimationFrame(() => this.scrollTo(start, true));
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', onKey);
      stage.onPick = null;
      stage.focus = null;
    };
  });

  show(i: number) {
    const previous = this.stop;
    this.index = i;
    const stop = this.stop;
    if (stop) this.stage.showStop(stop, previous, pad());
    else this.stage.showWorld(pad());
    this.args.onAt(stop?.slug ?? null);
  }

  scrollTo(i: number, instant = false) {
    document.querySelector(`.globe-step[data-i="${i}"]`)?.scrollIntoView({
      block: 'center',
      behavior: instant || reduced() ? 'instant' : 'smooth',
    });
  }

  <template>
    <div class="globe-steps" {{this.watch}}>
      <section class="globe-step globe-intro" data-i="-1">
        <span class="kicker">{{@set.kicker}}</span>
        <h1 class="display">{{@set.title}}</h1>
        <p class="muted">{{@set.stops.length}}
          stops, from the first to the latest. Scroll, or press
          <kbd>J</kbd>
          and
          <kbd>K</kbd>.</p>
        {{#if @set.whole}}<HostCard />{{/if}}
        {{#unless @set.whole}}<LinkTo @route="index" class="btn small">← The
            whole tour</LinkTo>{{/unless}}
      </section>
      {{#each @set.stops as |stop i|}}
        <section
          class="globe-step"
          data-i={{i}}
          aria-label="{{stop.title}}, {{stop.city}}"
        ></section>
      {{/each}}
    </div>
    {{#if this.stop}}
      <NowCard
        @stop={{this.stop}}
        @index={{this.index}}
        @total={{@set.stops.length}}
      />
    {{/if}}
  </template>
}
