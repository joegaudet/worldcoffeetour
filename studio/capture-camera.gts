import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { htmlSafe } from '@ember/template';
import { waitForPromise } from '@ember/test-waiters';
import { machine } from '@switchyard-ts/ember';
import { modifier } from 'ember-modifier';
import type Owner from '@ember/owner';
import { isDestroying, registerDestructor } from '@ember/destroyable';
import {
  canRecord,
  captureMachine,
  CaptureState,
  photoOf,
  srcObject,
  type CaptureMachine,
} from '@ember-joinery/primitives/capture';
import { Camera, ImagePlus } from './icons';
import {
  ShutterGesture,
  ZoomWheel,
  ZoomWheelState,
  pinchZoom,
  zoomStops,
  type ZoomSpan,
} from './camera-gesture';
import { asSwitch, tick, ticksBySwitch } from './haptics';
import { Icon } from '@ember-joinery/ember';

interface Signature {
  Args: {
    onPhoto: (photo: Blob) => void;
    onClip: (clip: Blob) => void;
    onFiles: (files: File[]) => void;
    /** The shots so far, and the uploads that are not done. */
    count?: number;
    /** The pictures of the last shots, in order (null: a clip with no still yet). */
    recent?: (string | null)[];
    /** An upload failed: the stack shows it, and its tray has "Retry". */
    failed?: boolean;
    /** Gives the camera to the page, for the shutter of the rail. Null when the camera goes. */
    onCamera?: (camera: CaptureCamera | null) => void;
  };
  Blocks: {
    /** Over the picture, at the top: the cafe and the step. */
    top: [];
    /** In the tray of the stack: the strip of shots. */
    strip: [];
    /** At the right of the shutter: "Next". */
    next: [];
  };
}

/** The zoom of a camera that has none of its own: the preview and the photo are cropped. */
const DIGITAL: ZoomSpan = { min: 1, max: 4 };

/** The zoom wheel: its circle has its centre at the shutter of the rail, past the edge. */
const WHEEL = { cx: 298, cy: 200, r: 176, degreesPerStop: 15 };

/** The middle of the frame, cropped by the zoom, as a JPEG. */
async function croppedPhoto(video: HTMLVideoElement, zoom: number) {
  const width = Math.round(video.videoWidth / zoom);
  const height = Math.round(video.videoHeight / zoom);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas
    .getContext('2d')!
    .drawImage(
      video,
      (video.videoWidth - width) / 2,
      (video.videoHeight - height) / 2,
      width,
      height,
      0,
      0,
      width,
      height,
    );
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('The photo has no data.')),
      'image/jpeg',
      0.92,
    ),
  );
}

/**
 * Makes an element a shutter of the camera: a tap is a photo, a hold is a clip, and a drag is the
 * zoom. The page has one (in the viewfinder), and the rail of the iPhone Duo has one.
 */
export function bindShutter(
  element: HTMLElement,
  camera: () => CaptureCamera | null,
  { inStrip = false } = {},
) {
  const off = inStrip ? bindStripShutter(element, camera) : undefined;
  const listeners: [string, (event: Event) => void][] = [
    ['pointerdown', (e) => camera()?.shutterDown(e as PointerEvent)],
    ['pointermove', (e) => camera()?.shutterMove(e as PointerEvent)],
    ['pointerup', () => camera()?.shutterUp()],
    ['pointercancel', () => camera()?.shutterCancel()],
    // No "Save image" or text menu on a long press (iOS).
    ['contextmenu', (e) => e.preventDefault()],
  ];
  // A drag on the shutter is the zoom, not a scroll of the page.
  element.style.touchAction = 'none';
  for (const [type, listener] of listeners)
    element.addEventListener(type, listener);
  return () => {
    off?.();
    for (const [type, listener] of listeners)
      element.removeEventListener(type, listener);
  };
}

/**
 * The shutter of the rail in the system strip of the iPhone Duo. A touch in the strip has
 * `<html>` as its target, and Joinery's shell sends the control only the click of a tap. A hold
 * and a drag need the touch itself: the document gives it, and the place of the finger says
 * that it is on this shutter.
 */
function bindStripShutter(
  element: HTMLElement,
  camera: () => CaptureCamera | null,
) {
  const page = element.ownerDocument;
  let finger: number | undefined;
  const isOnShutter = (event: PointerEvent) => {
    if (event.target !== page.documentElement && event.target !== page.body)
      return false;
    const box = element.getBoundingClientRect();
    return (
      !element.closest('[inert]') &&
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom
    );
  };
  const down = (event: PointerEvent) => {
    if (!isOnShutter(event)) return;
    finger = event.pointerId;
    camera()?.shutterDown(event);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId === finger) camera()?.shutterMove(event);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== finger) return;
    finger = undefined;
    camera()?.shutterUp();
  };
  const cancel = (event: PointerEvent) => {
    if (event.pointerId !== finger) return;
    finger = undefined;
    camera()?.shutterCancel();
  };
  page.addEventListener('pointerdown', down);
  page.addEventListener('pointermove', move);
  page.addEventListener('pointerup', up);
  page.addEventListener('pointercancel', cancel);
  return () => {
    page.removeEventListener('pointerdown', down);
    page.removeEventListener('pointermove', move);
    page.removeEventListener('pointerup', up);
    page.removeEventListener('pointercancel', cancel);
  };
}

/**
 * The viewfinder (design B): the camera fills the screen, and the controls float on it. The
 * stack of the last shots is at the left (a tap opens the tray, with the library), the shutter
 * in the middle (tap for a photo, hold for a clip), and Next at the right. It uses Joinery's
 * capture machine, not its `CameraCapture`, for its own controls.
 */
export default class CaptureCamera extends Component<Signature> {
  readonly capture: CaptureMachine;
  @tracked trayOpen = false;
  #video: HTMLVideoElement | null = null;
  #pressedAt = 0;
  #startY = 0;
  #zoomAtPress = 1;
  /** The zoom of a camera that has no zoom of its own. */
  @tracked digital = 1;

  /** On an iPhone a label of a switch is over the shutter: its tap is the haptic tick. */
  #hasSwitch = ticksBySwitch();

  get showsTick(): boolean {
    return this.#hasSwitch && this.isLive;
  }

  /** One press on a shutter: a tap, a hold or a drag. */
  gesture = machine(
    this,
    new ShutterGesture({
      photo: () => void this.#photo(),
      record: () => {
        if (canRecord()) this.capture.record();
      },
      stop: () => {
        if (this.isRecording) this.capture.stopRecording();
      },
      zoom: (by) => this.setZoom(this.#zoomAtPress * by),
    }),
  );
  /** The zoom wheel shows on a change of the zoom, then goes away. */
  wheel = machine(this, new ZoomWheel());

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.capture = captureMachine(this, {
      mediaDevices: () =>
        typeof navigator === 'undefined' ? undefined : navigator.mediaDevices,
      audio: () => true,
      recorded: (clip) => this.args.onClip(clip),
    });
    this.capture.facingMode = 'environment';
    // The camera starts with the step: on a phone at the cafe there is nothing else to do. After
    // the render: the machine changes tracked state at once, which a render must not do.
    void Promise.resolve().then(() => {
      if (!isDestroying(this)) this.capture.open();
    });
    args.onCamera?.(this);
    registerDestructor(this, () => args.onCamera?.(null));
  }

  get isLive() {
    return (
      this.capture.state === CaptureState.Live ||
      this.capture.state === CaptureState.Recording
    );
  }

  get isRecording() {
    return this.capture.state === CaptureState.Recording;
  }

  get isOff() {
    const state = this.capture.state;
    return (
      state === CaptureState.Idle ||
      state === CaptureState.Denied ||
      state === CaptureState.NoDevice
    );
  }

  get isBlocked() {
    return this.capture.state === CaptureState.Denied;
  }

  get elapsed() {
    const s = this.capture.elapsed;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** The last three shots, the newest on top, for the stack. */
  get recent(): (string | null)[] {
    return (this.args.recent ?? []).slice(-3);
  }

  get stackLabel(): string {
    const n = this.args.count ?? 0;
    if (this.args.failed) return 'Shots: an upload failed';
    return n ? `${n} ${n === 1 ? 'shot' : 'shots'}` : 'Shots and the library';
  }

  toggleTray = () => {
    this.trayOpen = !this.trayOpen;
  };

  keep = modifier((video: HTMLVideoElement) => {
    this.#video = video;
    return () => {
      if (this.#video === video) this.#video = null;
    };
  });

  start = () => this.capture.open();

  async #photo() {
    const video = this.#video;
    if (!video || this.capture.state !== CaptureState.Live) return;
    tick();
    this.args.onPhoto(
      this.digital === 1
        ? await photoOf(video)
        : await waitForPromise(croppedPhoto(video, this.digital)),
    );
  }

  /** The zoom range of the camera, or the digital one. */
  get span(): ZoomSpan {
    return this.capture.capabilities.zoom ?? DIGITAL;
  }

  get zoom(): number {
    return this.capture.capabilities.zoom
      ? (this.capture.zoom ?? this.span.min)
      : this.digital;
  }

  setZoom = (zoom: number) => {
    const value = Math.min(this.span.max, Math.max(this.span.min, zoom));
    // shortcut: the digital zoom crops the preview and the photo, and a clip records the whole
    // frame. Crop the clip (a canvas stream) when a phone with no zoom of its own needs it.
    if (this.capture.capabilities.zoom) void this.capture.setZoom(value);
    else this.digital = value;
    this.wheel.changed();
  };

  get readout(): string {
    return `${Number(this.zoom.toFixed(1))}×`;
  }

  get previewStyle() {
    return htmlSafe(`transform: scale(${Number(this.digital.toFixed(3))})`);
  }

  get wheelOn(): boolean {
    return this.wheel.matches(ZoomWheelState.Shown);
  }

  /** The one-tap zoom buttons. A camera with one stop has none. */
  get stops() {
    const stops = zoomStops(this.span);
    // No zoom buttons over "The camera is off".
    return stops.length < 2 || !this.isLive
      ? []
      : stops.map((value) => ({
          value,
          label: `${value}×`,
          name: `Zoom ${value}×`,
          on: Math.abs(this.zoom - value) < 0.05 ? 'true' : 'false',
        }));
  }

  /** Where the zoom `to` is on the wheel: the zoom now is at the mark, at the left. */
  #onWheel(to: number, radius: number) {
    const angle =
      (-(Math.log2(to) - Math.log2(this.zoom)) *
        WHEEL.degreesPerStop *
        Math.PI) /
      180;
    return {
      x: WHEEL.cx - radius * Math.cos(angle),
      y: WHEEL.cy + radius * Math.sin(angle),
    };
  }

  /** The lines of the wheel: four for each doubling of the zoom, and a long one at each doubling. */
  get ticks() {
    const ticks = [];
    const from = Math.ceil(Math.log2(this.span.min) * 4);
    const to = Math.floor(Math.log2(this.span.max) * 4);
    for (let quarter = from; quarter <= to; quarter++) {
      const zoom = 2 ** (quarter / 4);
      const long = quarter % 4 === 0;
      const a = this.#onWheel(zoom, WHEEL.r);
      const b = this.#onWheel(zoom, WHEEL.r - (long ? 16 : 9));
      ticks.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, long });
    }
    return ticks;
  }

  get wheelLabels() {
    return [0.5, 1, 2, 5]
      .filter((zoom) => zoom >= this.span.min && zoom <= this.span.max)
      .map((zoom) => {
        const at = this.#onWheel(zoom, WHEEL.r - 32);
        return { x: at.x, y: at.y + 4, text: `${zoom}×` };
      });
  }

  shutter = modifier((element: HTMLElement) =>
    bindShutter(element, () => this),
  );

  /** A finger goes down on a shutter (see `bindShutter`). */
  shutterDown = (event: PointerEvent) => {
    this.#pressedAt = Date.now();
    if (!this.isLive || !this.gesture.can.press) return;
    // The moves of the finger come to the shutter, also when the finger is not on it.
    const shutter = event.currentTarget;
    if (event.isTrusted && shutter instanceof HTMLElement)
      shutter.setPointerCapture(event.pointerId);
    this.#startY = event.clientY;
    this.#zoomAtPress = this.zoom;
    this.gesture.press();
  };

  shutterMove = (event: PointerEvent) => {
    if (this.gesture.can.move) this.gesture.move(event.clientY - this.#startY);
  };

  shutterUp = () => {
    // The click that comes after the release is not a second photo.
    this.#pressedAt = Date.now();
    if (this.gesture.can.release) this.gesture.release();
  };

  shutterCancel = () => {
    if (this.gesture.can.cancel) this.gesture.cancel();
  };

  /** Two fingers on the preview: the zoom follows the distance between them. */
  pinch = modifier((element: HTMLElement) => {
    const fingers = new Map<number, { x: number; y: number }>();
    let startGap = 0;
    let startZoom = 1;
    const gap = () => {
      const [a, b] = [...fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const down = (event: PointerEvent) => {
      // A finger on a control is not part of a pinch.
      const control = (event.target as Element).closest(
        'button, a, input, label, [role="dialog"]',
      );
      if (control && element.contains(control)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size !== 2) return;
      startGap = gap();
      startZoom = this.zoom;
    };
    const move = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size === 2 && startGap > 0)
        this.setZoom(pinchZoom(startZoom, gap() / startGap, this.span));
    };
    const up = (event: PointerEvent) => fingers.delete(event.pointerId);
    // Safari has its own pinch (the zoom of the page): it must not start.
    const noPageZoom = (event: Event) => event.preventDefault();
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('gesturestart', noPageZoom);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('gesturestart', noPageZoom);
    };
  });

  /** A click with no press before it: the keyboard (Enter or Space). */
  clicked = () => {
    // A press is under way, or was a moment ago: the gesture has the photo or the clip.
    if (!this.gesture.can.press || Date.now() - this.#pressedAt < 1000) return;
    if (this.isRecording) this.capture.stopRecording();
    else void this.#photo();
  };

  chooseFiles = (event: Event) => {
    const root = (event.currentTarget as HTMLElement).closest('.viewfinder');
    root?.querySelector<HTMLInputElement>('input[type=file]')?.click();
  };

  choseFiles = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (files.length) this.args.onFiles(files);
    input.value = '';
  };

  <template>
    <div class="viewfinder" data-testid="viewfinder" {{this.pinch}}>
      {{#if this.capture.stream}}
        <video
          class="viewfinder-video"
          aria-label="Camera preview"
          autoplay
          muted
          playsinline
          style={{this.previewStyle}}
          {{srcObject this.capture.stream}}
          {{this.keep}}
        ></video>
      {{/if}}
      {{#if this.isOff}}
        <div class="viewfinder-off">
          <p>{{if
              this.isBlocked
              "Allow the camera in your browser settings, or choose files."
              "The camera is off."
            }}</p>
          <button
            type="button"
            class="glass-button"
            data-testid="camera-start"
            {{on "click" this.start}}
          ><Icon @icon={{Camera}} />Start camera</button>
        </div>
      {{/if}}

      <div class="viewfinder-top">{{yield to="top"}}</div>
      {{#if this.isRecording}}
        <p class="viewfinder-rec" role="status" data-testid="camera-recording">
          <span aria-hidden="true"></span>Recording
          <span role="timer">{{this.elapsed}}</span>
        </p>
      {{/if}}

      {{#if this.trayOpen}}
        <div
          class="viewfinder-tray"
          role="dialog"
          aria-label="Shots"
          data-testid="shot-tray"
        >
          {{yield to="strip"}}
          <button
            type="button"
            class="glass-button"
            {{on "click" this.chooseFiles}}
          ><Icon @icon={{ImagePlus}} />Add from the library</button>
        </div>
      {{/if}}
      <div
        class="zoom-wheel"
        aria-hidden="true"
        data-testid="zoom-wheel"
        data-on={{if this.wheelOn ""}}
      >
        <svg class="zoom-wheel-arc" viewBox="0 0 200 400">
          <circle class="zoom-wheel-band" cx="298" cy="200" r="152" />
          {{#each this.ticks as |tick|}}
            <line
              class="zoom-wheel-tick {{if tick.long 'is-long'}}"
              x1={{tick.x1}}
              y1={{tick.y1}}
              x2={{tick.x2}}
              y2={{tick.y2}}
            />
          {{/each}}
          {{#each this.wheelLabels as |label|}}
            <text
              class="zoom-wheel-label"
              x={{label.x}}
              y={{label.y}}
            >{{label.text}}</text>
          {{/each}}
          <path class="zoom-wheel-mark" d="M118 200 l-10 -7 v14 z" />
        </svg>
        <span
          class="zoom-readout"
          data-testid="zoom-readout"
        >{{this.readout}}</span>
      </div>
      {{#if this.stops.length}}
        <div class="zoom-stops" role="group" aria-label="Zoom">
          {{#each this.stops as |stop|}}
            <button
              type="button"
              class="zoom-stop"
              aria-label={{stop.name}}
              aria-pressed={{stop.on}}
              data-testid="zoom-stop"
              {{on "click" (fn this.setZoom stop.value)}}
            >{{stop.label}}</button>
          {{/each}}
        </div>
      {{/if}}
      <div class="viewfinder-controls">
        <button
          type="button"
          class="shot-stack {{if @failed 'has-failed'}}"
          aria-label={{this.stackLabel}}
          aria-expanded={{if this.trayOpen "true" "false"}}
          data-testid="shot-stack"
          {{on "click" this.toggleTray}}
        >
          {{#each this.recent as |shot|}}
            <span class="shot-stack-card">{{#if shot}}<img
                  src={{shot}}
                  alt=""
                />{{/if}}</span>
          {{else}}
            <span class="shot-stack-card is-empty"><svg
                class="shot-stack-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
              ><rect x="3" y="3" width="18" height="18" rx="3" /><circle
                  cx="9"
                  cy="9"
                  r="2"
                /><path d="M21 15l-5-5L5 21" /></svg></span>
          {{/each}}
          {{#if @count}}<span class="shot-stack-count">{{if
                @failed
                "!"
                @count
              }}</span>{{/if}}
        </button>
        <div class="shutter-seat">
          <button
            type="button"
            class="shutter {{if this.isRecording 'is-recording'}}"
            aria-label={{if this.isRecording "Stop the clip" "Take photo"}}
            data-testid="shutter"
            disabled={{if this.isLive false true}}
            {{this.shutter}}
            {{on "click" this.clicked}}
          ><span class="shutter-dot" aria-hidden="true"></span></button>
          {{#if this.showsTick}}
            {{! The finger lands here, and VoiceOver and the keyboard use the button. }}
            <label
              class="shutter-tick"
              aria-hidden="true"
              data-testid="shutter-tick"
              {{this.shutter}}
            ><input
                type="checkbox"
                tabindex="-1"
                aria-label="Haptic tick"
                {{asSwitch}}
              /></label>
          {{/if}}
        </div>
        <div class="viewfinder-next">{{yield to="next"}}</div>
      </div>
      <input
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        tabindex="-1"
        aria-label="Choose files"
        {{on "change" this.choseFiles}}
      />
    </div>
  </template>
}
