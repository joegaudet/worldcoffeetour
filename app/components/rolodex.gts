import Component from '@glimmer/component';
import { action } from '@ember/object';
import { on } from '@ember/modifier';
import { fn, get } from '@ember/helper';
import { htmlSafe } from '@ember/template';
import { modifier } from 'ember-modifier';
import Crema from './crema';
import { stampDate } from 'worldcoffeetour/utils/format';
import type { Stop } from 'worldcoffeetour/utils/tour';

interface Signature {
  Element: HTMLElement;
  Args: {
    /** The stops in visit order. */
    stops: Stop[];
    /** The stop in view; -1 before the tour starts. */
    index: number;
    onIndex: (index: number) => void;
    /** A tap on the front card. The card element is for the page turn. */
    onOpen: (stop: Stop, card: HTMLElement) => void;
  };
}

interface Card {
  stop: Stop;
  i: number;
  front: boolean;
  side: 'before' | 'front' | 'after';
  style: ReturnType<typeof htmlSafe>;
}

/** The cards on each side of the front card. */
const SPAN = 3;
/** Wheel distance (px) for one flip; a mouse notch is about 100. */
const NOTCH = 60;
/** Pointer travel (px) that makes a swipe, not a tap. */
const SWIPE = 40;

/**
 * The stops as a rolodex: a drum of cards, one in front. The wheel over the deck, a vertical
 * swipe, the buttons and the keys of the page flip it; a tap on the front card opens the stop.
 * Before the tour starts (-1), the front card starts it. It renders the same on the server.
 */
export default class Rolodex extends Component<Signature> {
  #wheel = 0;
  #down: { y: number; id: number } | null = null;
  #swiped = false;

  get at() {
    return Math.max(this.args.index, 0);
  }

  get started() {
    return this.args.index >= 0;
  }

  get cards(): Card[] {
    const { stops } = this.args;
    const cards: Card[] = [];
    for (let d = -SPAN; d <= SPAN; d++) {
      const i = this.at + d;
      const stop = stops[i];
      if (!stop) continue;
      const far = Math.abs(d);
      cards.push({
        stop,
        i,
        front: d === 0,
        side: d < 0 ? 'before' : d > 0 ? 'after' : 'front',
        // The drum: the cards before and after turn away from you, up and down.
        style: htmlSafe(
          `transform: rotateX(${-d * 34}deg) translateY(${d * 30}px); z-index: ${40 - far * 10}; opacity: ${far > 2 ? 0 : d === 0 ? 1 : 0.72}`,
        ),
      });
    }
    return cards;
  }

  get position() {
    const total = this.args.stops.length;
    return this.started
      ? `${this.args.index + 1} / ${total}`
      : `${total} stops`;
  }

  get atStart() {
    return this.args.index <= 0;
  }

  get atEnd() {
    return this.args.index >= this.args.stops.length - 1;
  }

  label = (stop: Stop) =>
    this.started
      ? `Open ${stop.title}, ${stop.city}`
      : `Start the tour at ${stop.title}, ${stop.city}`;

  count = (i: number) => `${i + 1} of ${this.args.stops.length}`;

  move(to: number) {
    const last = this.args.stops.length - 1;
    const i = Math.max(0, Math.min(last, to));
    if (i !== this.args.index) this.args.onIndex(i);
  }

  @action previous() {
    this.move(this.args.index - 1);
  }

  @action next() {
    this.move(this.args.index + 1);
  }

  @action wheel(event: WheelEvent) {
    event.preventDefault();
    this.#wheel += event.deltaY;
    if (Math.abs(this.#wheel) < NOTCH) return;
    this.move(this.args.index + Math.sign(this.#wheel));
    this.#wheel = 0;
  }

  /** A vertical swipe on the drum flips a card. A modifier, so a tap stays a click. */
  swipe = modifier((drum: HTMLElement) => {
    const down = (event: PointerEvent) => {
      this.#down = { y: event.clientY, id: event.pointerId };
      this.#swiped = false;
    };
    const up = (event: PointerEvent) => {
      const start = this.#down;
      this.#down = null;
      if (!start || start.id !== event.pointerId) return;
      const dy = event.clientY - start.y;
      if (Math.abs(dy) < SWIPE) return;
      // Up shows the next stop, as a page goes up.
      this.#swiped = true;
      this.move(this.args.index + (dy < 0 ? 1 : -1));
    };
    drum.addEventListener('pointerdown', down);
    drum.addEventListener('pointerup', up);
    return () => {
      drum.removeEventListener('pointerdown', down);
      drum.removeEventListener('pointerup', up);
    };
  });

  @action open(stop: Stop, event: MouseEvent) {
    event.preventDefault();
    if (this.#swiped) {
      this.#swiped = false;
      return;
    }
    if (!this.started) this.args.onIndex(0);
    else this.args.onOpen(stop, event.currentTarget as HTMLElement);
  }

  <template>
    <div
      class="rolodex"
      role="group"
      aria-label="Stops"
      aria-roledescription="rolodex"
      {{on "wheel" this.wheel}}
      ...attributes
    >
      <div class="rolodex-drum" {{this.swipe}}>
        {{#each this.cards key="i" as |card|}}
          <a
            class="rolodex-card"
            href="/coffee/{{card.stop.slug}}/"
            style={{card.style}}
            data-front={{if card.front "true"}}
            data-side={{card.side}}
            aria-label={{if card.front (this.label card.stop)}}
            aria-hidden={{unless card.front "true"}}
            inert={{unless card.front true}}
            draggable="false"
            {{on "click" (fn this.open card.stop)}}
          >
            <span class="rolodex-photo">{{#if card.stop.photos.length}}<img
                  src={{get card.stop.photos 0}}
                  alt=""
                  draggable="false"
                />{{/if}}</span>
            <span class="rolodex-text">
              <span class="kicker">{{this.count card.i}}
                ·
                {{stampDate card.stop.visited}}</span>
              <b>{{card.stop.title}}</b>
              <span class="mono muted rolodex-place">{{card.stop.city}},
                {{card.stop.country}}
                {{#if card.stop.rating}}<Crema
                    @rating={{card.stop.rating}}
                  />{{/if}}</span>
            </span>
          </a>
        {{/each}}
      </div>
      <div class="rolodex-controls">
        <button
          type="button"
          class="rolodex-btn"
          aria-label="Previous stop"
          disabled={{this.atStart}}
          {{on "click" this.previous}}
        >↑</button>
        <span class="rolodex-count mono" role="status">{{this.position}}</span>
        <button
          type="button"
          class="rolodex-btn"
          aria-label="Next stop"
          disabled={{this.atEnd}}
          {{on "click" this.next}}
        >↓</button>
      </div>
    </div>
  </template>
}
