import { Machine, State, transition } from '@switchyard-ts/core';

/** Cards for each second: under this the drum rests on the nearest card. */
export const REST_SPEED = 0.6;
/** The limit of a flick, in cards for each second. */
export const MAX_SPEED = 28;
/** The time (s) in which the speed goes to about a third: a long, slow stop. */
const SLOW_S = 0.85;
/** A finger that stays this long (s) before the release does not flick. */
const PAUSE_S = 0.09;

export interface Drum {
  /** The card at the front. A part of a card while the drum turns. */
  position: number;
  /** Cards for each second. */
  speed: number;
}

/** The drum after `dt` seconds with no finger on it. It stops at card 0 and at card `last`. */
export function coast(
  { position, speed }: Drum,
  dt: number,
  last: number,
): Drum {
  const next = position + speed * dt;
  if (next <= 0) return { position: 0, speed: 0 };
  if (next >= last) return { position: last, speed: 0 };
  return { position: next, speed: speed * Math.exp(-dt / SLOW_S) };
}

/** The speed of a release: the last move (`cards` in `seconds`), `idle` seconds before it. */
export function flick(cards: number, seconds: number, idle: number): number {
  if (idle > PAUSE_S) return 0;
  const speed = cards / Math.max(seconds, 0.008);
  return Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed));
}

export class SpinState extends State {
  declare private readonly brand: never;
  /** The drum is on a card. The page and the map have that card. */
  static Idle = SpinState.of('idle');
  /** A finger has the drum. */
  static Held = SpinState.of('held');
  /** The drum turns with no finger on it, until it rests. */
  static Coasting = SpinState.of('coasting');
}

/** The turn of the rolodex. The map moves only when the drum rests. */
export class Spin extends Machine<SpinState> {
  @transition({ from: SpinState.Idle, to: SpinState.Held })
  @transition({ from: SpinState.Coasting, to: SpinState.Held })
  grab() {}

  /** The finger went up before it moved: a tap on the card. */
  @transition({ from: SpinState.Held, to: SpinState.Idle })
  tap() {}

  @transition({ from: SpinState.Held, to: SpinState.Coasting })
  release() {}

  /** The wheel turns the drum. */
  @transition({ from: SpinState.Idle, to: SpinState.Coasting })
  @transition({ from: SpinState.Coasting, to: SpinState.Coasting })
  nudge() {}

  @transition({ from: SpinState.Coasting, to: SpinState.Idle })
  rest() {}
}
