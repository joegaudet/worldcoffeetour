import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import { buildWaiter } from '@ember/test-waiters';
import { machine } from '@switchyard-ts/ember';
import { Spin, REST_SPEED, coast, flick } from 'worldcoffeetour/utils/spin';
import { action } from '@ember/object';
import { on } from '@ember/modifier';
import { fn, get } from '@ember/helper';
import { htmlSafe } from '@ember/template';
import { modifier } from 'ember-modifier';
import Crema from './crema';
import { countOf, stampDate } from 'worldcoffeetour/utils/format';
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
/** Wheel distance (px) for one card; a mouse notch is about 100. */
const NOTCH = 100;
/** Pointer travel (px) for one card. */
const CARD_PX = 64;
/** Pointer travel (px) that makes a drag, not a tap. */
const TAP_SLOP = 6;
/** The drum rests this long (ms) after the last move of the wheel. */
const WHEEL_REST_MS = 160;

const waiter = buildWaiter('rolodex:spin');
const seconds = () => performance.now() / 1000;

/**
 * The stops as a rolodex: a drum of cards, one in front. A drag turns the drum with the finger,
 * and a flick spins it on until it slows and rests on a card. The wheel turns it too. The page
 * (and its map) gets the new stop only when the drum rests, so the map does not move for each
 * card that goes by. The buttons and the keys of the page flip one card; a tap on the front card
 * opens the stop. Before the tour starts (-1), the front card starts it. It renders the same on
 * the server.
 */
export default class Rolodex extends Component<Signature> {
  /** Where the drum is while it turns: a card and a part of a card. Null when it rests. */
  @tracked spin: number | null = null;
  turn = machine(this, new Spin());
  #speed = 0;
  #frame = 0;
  #lastFrame = 0;
  #restAfter = 0;
  #waiting: unknown;
  #down: { y: number; id: number; position: number } | null = null;
  /** The last two places of the finger, for the speed of the release. */
  #trail: { position: number; at: number }[] = [];
  #swiped = false;

  constructor(owner: unknown, args: Signature['Args']) {
    super(owner as never, args);
    registerDestructor(this, () => this.#halt());
  }

  get at() {
    return Math.max(this.args.index, 0);
  }

  get last() {
    return this.args.stops.length - 1;
  }

  get place() {
    return this.spin ?? this.at;
  }

  /** The card at the front now. */
  get front() {
    return Math.max(0, Math.min(this.last, Math.round(this.place)));
  }

  get spinning() {
    return this.spin !== null;
  }

  get started() {
    return this.args.index >= 0;
  }

  get cards(): Card[] {
    const { stops } = this.args;
    const cards: Card[] = [];
    for (let step = -SPAN; step <= SPAN; step++) {
      const i = this.front + step;
      const stop = stops[i];
      if (!stop) continue;
      // While the drum turns, a card is a part of a step from its place.
      const d = i - this.place;
      const far = Math.abs(d);
      cards.push({
        stop,
        i,
        front: step === 0,
        side: step < 0 ? 'before' : step > 0 ? 'after' : 'front',
        // The drum: the cards before and after turn away from you, up and down.
        style: htmlSafe(
          `transform: rotateX(${(-d * 34).toFixed(2)}deg) translateY(${(d * 30).toFixed(2)}px); z-index: ${40 - Math.round(far * 10)}; opacity: ${far > 2.5 ? 0 : step === 0 ? 1 : 0.72}`,
        ),
      });
    }
    return cards;
  }

  get position() {
    const total = this.args.stops.length;
    return this.started || this.spinning
      ? `${this.front + 1} / ${total}`
      : countOf(total, 'stop');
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
    const i = Math.max(0, Math.min(this.last, to));
    if (i !== this.args.index) this.args.onIndex(i);
  }

  @action previous() {
    this.move(this.args.index - 1);
  }

  @action next() {
    this.move(this.args.index + 1);
  }

  /** The wheel turns the drum. It rests a moment after the last move of the wheel. */
  @action wheel(event: WheelEvent) {
    event.preventDefault();
    if (!this.turn.can.nudge) return;
    this.turn.nudge();
    this.#to(this.place + event.deltaY / NOTCH);
    this.#speed = 0;
    this.#restAfter = seconds() + WHEEL_REST_MS / 1000;
    this.#run();
  }

  #to(position: number) {
    this.spin = Math.max(0, Math.min(this.last, position));
  }

  /** Turns the drum on each frame until it rests. `settled()` waits for the rest. */
  #run() {
    if (this.#frame) return;
    this.#waiting ??= waiter.beginAsync();
    this.#lastFrame = seconds();
    const frame = () => {
      const now = seconds();
      const drum = coast(
        { position: this.place, speed: this.#speed },
        Math.min(now - this.#lastFrame, 0.05),
        this.last,
      );
      this.#lastFrame = now;
      this.#speed = drum.speed;
      this.spin = drum.position;
      if (Math.abs(drum.speed) <= REST_SPEED && now >= this.#restAfter) {
        this.#frame = 0;
        this.#rest();
      } else this.#frame = requestAnimationFrame(frame);
    };
    this.#frame = requestAnimationFrame(frame);
  }

  #halt() {
    // The server has no frames: it renders the drum at rest, and must not call the browser.
    if (this.#frame) cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    if (this.#waiting) waiter.endAsync(this.#waiting);
    this.#waiting = undefined;
  }

  /** The drum rests on the nearest card. Only now the page, and its map, get the stop. */
  #rest() {
    const to = this.front;
    this.#halt();
    this.#speed = 0;
    if (this.turn.can.rest) this.turn.rest();
    this.move(to);
    // The card goes the last part of the step with the motion of the style sheet.
    this.spin = null;
  }

  /** A drag on the drum turns it with the finger, and a flick spins it on. A tap stays a click. */
  swipe = modifier((drum: HTMLElement) => {
    const down = (event: PointerEvent) => {
      // A finger on a drum that spins stops it, and is not a tap on the card.
      this.#swiped = this.spinning;
      this.#halt();
      if (!this.turn.can.grab) return;
      this.turn.grab();
      this.#down = {
        y: event.clientY,
        id: event.pointerId,
        position: this.place,
      };
      this.#trail = [{ position: this.place, at: seconds() }];
    };
    const move = (event: PointerEvent) => {
      const start = this.#down;
      if (!start || start.id !== event.pointerId) return;
      const dy = event.clientY - start.y;
      if (!this.#swiped && Math.abs(dy) < TAP_SLOP) return;
      this.#swiped = true;
      // Up shows the next stop, as a page goes up.
      this.#to(start.position - dy / CARD_PX);
      this.#trail = [
        ...this.#trail.slice(-1),
        { position: this.place, at: seconds() },
      ];
    };
    const up = (event: PointerEvent) => {
      const start = this.#down;
      if (!start || start.id !== event.pointerId) return;
      this.#down = null;
      if (!this.spinning) {
        this.turn.tap();
        return;
      }
      this.turn.release();
      const [before, after] = this.#trail;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.#speed =
        before && after && !still
          ? flick(
              after.position - before.position,
              after.at - before.at,
              seconds() - after.at,
            )
          : 0;
      this.#restAfter = 0;
      this.#run();
    };
    drum.addEventListener('pointerdown', down);
    drum.addEventListener('pointermove', move);
    drum.addEventListener('pointerup', up);
    drum.addEventListener('pointercancel', up);
    return () => {
      drum.removeEventListener('pointerdown', down);
      drum.removeEventListener('pointermove', move);
      drum.removeEventListener('pointerup', up);
      drum.removeEventListener('pointercancel', up);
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
      data-spinning={{if this.spinning ""}}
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
