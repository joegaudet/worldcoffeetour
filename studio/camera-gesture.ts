import {
  Machine,
  State,
  after,
  always,
  onEntry,
  onExit,
  transition,
} from '@switchyard-ts/core';

/** A drag shorter than this is a tap or a hold, not a zoom. */
export const DEAD_PX = 10;
/** The drag that doubles (up) or halves (down) the zoom. */
export const DOUBLE_PX = 120;
/** A press longer than this on the shutter records a clip. */
export const HOLD_MS = 400;
/** The zoom wheel stays this long after the last change. */
export const WHEEL_MS = 1000;

export interface ZoomSpan {
  min: number;
  max: number;
}

const clamp = (zoom: number, { min, max }: ZoomSpan) =>
  Math.min(max, Math.max(min, zoom));

/** The zoom after a drag of `dy` px (up is negative). Logarithmic: equal steps feel equal. */
export const dragZoom = (start: number, dy: number, span: ZoomSpan) =>
  clamp(start * 2 ** (-dy / DOUBLE_PX), span);

/** The zoom after a pinch: `ratio` is the distance of the fingers now, divided by the start. */
export const pinchZoom = (start: number, ratio: number, span: ZoomSpan) =>
  clamp(start * ratio, span);

/** The one-tap stops that this camera has. */
export const zoomStops = (span: ZoomSpan) =>
  [0.5, 1, 2].filter((stop) => stop >= span.min && stop <= span.max);

export class ShutterState extends State {
  declare private readonly brand: never;
  static Idle = ShutterState.of('idle');
  /** A finger is down. It is not a hold and not a drag yet. */
  static Pressed = ShutterState.of('pressed');
  /** The finger went past the dead zone: the drag sets the zoom. */
  static Zooming = ShutterState.of('zooming');
  /** The hold records a clip until the release. A drag sets the zoom. */
  static Clip = ShutterState.of('clip');
}

/** What the gesture does to the camera. `zoom` gets a factor of the zoom at the press. */
export interface ShutterActions {
  photo: () => void;
  record: () => void;
  stop: () => void;
  zoom: (by: number) => void;
}

const NO_SPAN = { min: 0, max: Infinity };

/**
 * One press on a shutter (the one of the page, or the one of the rail on the iPhone Duo): a tap
 * is a photo, a hold is a clip, and a drag is the zoom.
 */
export class ShutterGesture extends Machine<ShutterState> {
  /** The drag from the press, in px. Up is negative. */
  dy = 0;

  /** The press is a tap until it is a drag or a hold. */
  tap = false;
  readonly #holdMs: number;

  constructor(
    private readonly actions: ShutterActions,
    holdMs = HOLD_MS,
  ) {
    super();
    this.#holdMs = holdMs;
  }

  get holdMs() {
    return this.#holdMs;
  }

  get isPastDeadZone() {
    return Math.abs(this.dy) > DEAD_PX;
  }

  @transition({ from: ShutterState.Idle, to: ShutterState.Pressed })
  press() {
    this.dy = 0;
    this.tap = true;
  }

  @transition({
    from: [ShutterState.Pressed, ShutterState.Zooming, ShutterState.Clip],
  })
  move(dy: number) {
    this.dy = dy;
    if (!this.isPastDeadZone) return;
    // The dead zone is not part of the zoom: the zoom starts at 1 at its edge.
    this.actions.zoom(dragZoom(1, dy - Math.sign(dy) * DEAD_PX, NO_SPAN));
  }

  @always({
    from: ShutterState.Pressed,
    to: ShutterState.Zooming,
    guard: (m: ShutterGesture) => m.isPastDeadZone,
  })
  dragged() {
    this.tap = false;
  }

  @after('holdMs', { from: ShutterState.Pressed, to: ShutterState.Clip })
  held() {}

  @onEntry(ShutterState.Clip)
  startClip() {
    this.tap = false;
    this.actions.record();
  }

  @onExit(ShutterState.Clip)
  stopClip() {
    this.actions.stop();
  }

  @transition({ from: ShutterState.Pressed, to: ShutterState.Idle })
  @transition({ from: ShutterState.Zooming, to: ShutterState.Idle })
  @transition({ from: ShutterState.Clip, to: ShutterState.Idle })
  release() {
    if (this.tap) this.actions.photo();
    this.tap = false;
  }

  /** The press was lost (a call, a second finger): no photo. */
  @transition({
    from: [ShutterState.Pressed, ShutterState.Zooming, ShutterState.Clip],
    to: ShutterState.Idle,
  })
  cancel() {}
}

export class ZoomWheelState extends State {
  declare private readonly brand: never;
  static Hidden = ZoomWheelState.of('hidden');
  static Shown = ZoomWheelState.of('shown');
}

/** The zoom wheel beside the shutter: it shows on a change of the zoom, then goes away. */
export class ZoomWheel extends Machine<ZoomWheelState> {
  readonly #stayMs: number;

  constructor(stayMs = WHEEL_MS) {
    super();
    this.#stayMs = stayMs;
  }

  get stayMs() {
    return this.#stayMs;
  }

  @transition({ from: ZoomWheelState.Hidden, to: ZoomWheelState.Shown })
  @transition({ from: ZoomWheelState.Shown, to: ZoomWheelState.Shown })
  changed() {}

  @after('stayMs', { from: ZoomWheelState.Shown, to: ZoomWheelState.Hidden })
  faded() {}
}
