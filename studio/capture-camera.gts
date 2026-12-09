import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import { modifier } from 'ember-modifier';
import { hold } from './hold';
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

interface Signature {
  Args: {
    onPhoto: (photo: Blob) => void;
    onClip: (clip: Blob) => void;
    onFiles: (files: File[]) => void;
  };
  Blocks: {
    /** Over the picture, at the top: the cafe and the step. */
    top: [];
    /** In the sheet, above the shutter: the strip of shots. */
    strip: [];
    /** At the end of the shutter row: "Next". */
    next: [];
  };
}

/** A press longer than this on the shutter records a clip. */
const HOLD_MS = 400;

/**
 * The viewfinder of Option A: the camera fills the screen, and a glass sheet at the bottom has
 * the shots, PHOTO or VIDEO, the library, the shutter and "Next". Tap the shutter for a photo;
 * hold it for a clip. It uses Joinery's capture machine, not its `CameraCapture`, for its own
 * controls.
 */
export default class CaptureCamera extends Component<Signature> {
  readonly capture: CaptureMachine;
  @tracked mode: 'photo' | 'video' = 'photo';
  #video: HTMLVideoElement | null = null;
  #hold: ReturnType<typeof setTimeout> | undefined;
  #pressedAt = 0;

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
    registerDestructor(this, () => clearTimeout(this.#hold));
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

  get isPhoto() {
    return this.mode === 'photo';
  }

  get shutterLabel() {
    if (this.isRecording) return 'Stop the clip';
    return this.isPhoto ? 'Take photo' : 'Record a clip';
  }

  get elapsed() {
    const s = this.capture.elapsed;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  keep = modifier((video: HTMLVideoElement) => {
    this.#video = video;
    return () => {
      if (this.#video === video) this.#video = null;
    };
  });

  start = () => this.capture.open();

  photoMode = () => {
    this.mode = 'photo';
  };

  videoMode = () => {
    if (canRecord()) this.mode = 'video';
  };

  async #photo() {
    const video = this.#video;
    if (!video || this.capture.state !== CaptureState.Live) return;
    this.args.onPhoto(await photoOf(video));
  }

  /** Photo mode: a hold records a clip until the release. Video mode: a tap starts or stops. */
  press = () => {
    this.#pressedAt = Date.now();
    if (!this.isLive) return;
    if (this.isRecording) {
      this.capture.stopRecording();
      return;
    }
    if (!this.isPhoto) {
      this.capture.record();
      return;
    }
    this.#hold = setTimeout(() => {
      this.#hold = undefined;
      this.capture.record();
    }, HOLD_MS);
  };

  release = () => {
    if (this.#hold) {
      clearTimeout(this.#hold);
      this.#hold = undefined;
      void this.#photo();
      return;
    }
    if (this.isPhoto && this.isRecording) this.capture.stopRecording();
  };

  /** A click with no press before it: the keyboard (Enter or Space). */
  clicked = () => {
    if (Date.now() - this.#pressedAt < 1000) return;
    if (this.isRecording) this.capture.stopRecording();
    else if (this.isPhoto) void this.#photo();
    else this.capture.record();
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
    <div class="viewfinder" data-testid="viewfinder">
      {{#if this.capture.stream}}
        <video
          class="viewfinder-video"
          aria-label="Camera preview"
          autoplay
          muted
          playsinline
          {{srcObject this.capture.stream}}
          {{this.keep}}
        ></video>
      {{/if}}
      {{#if this.isOff}}
        <div class="viewfinder-off">
          <p>{{if
              this.isBlocked
              "The camera is blocked. Allow it in the settings of the browser, or choose files."
              "The camera is off."
            }}</p>
          <button
            type="button"
            class="glass-button"
            data-testid="camera-start"
            {{on "click" this.start}}
          >Start camera</button>
        </div>
      {{/if}}

      <div class="viewfinder-top">{{yield to="top"}}</div>
      {{#if this.isRecording}}
        <p class="viewfinder-rec" role="status" data-testid="camera-recording">
          <span aria-hidden="true"></span>Recording
          <span role="timer">{{this.elapsed}}</span>
        </p>
      {{/if}}

      <div class="viewfinder-sheet">
        {{yield to="strip"}}
        <div class="viewfinder-modes" role="group" aria-label="Mode">
          <button
            type="button"
            class="mode-button"
            aria-pressed={{if this.isPhoto "true" "false"}}
            {{on "click" this.photoMode}}
          >Photo</button>
          <button
            type="button"
            class="mode-button"
            aria-pressed={{if this.isPhoto "false" "true"}}
            {{on "click" this.videoMode}}
          >Video</button>
        </div>
        <div class="viewfinder-row">
          <button
            type="button"
            class="round-button"
            aria-label="Choose from the library"
            {{on "click" this.chooseFiles}}
          ><svg viewBox="0 0 24 24" aria-hidden="true"><rect
                x="3"
                y="3"
                width="18"
                height="18"
                rx="3"
              /><circle cx="9" cy="9" r="2" /><path
                d="M21 15l-5-5L5 21"
              /></svg></button>
          <button
            type="button"
            class="shutter
              {{if this.isRecording 'is-recording'}}
              {{if this.isPhoto 'is-photo' 'is-video'}}"
            aria-label={{this.shutterLabel}}
            data-testid="shutter"
            disabled={{if this.isLive false true}}
            {{hold this.press this.release}}
            {{on "click" this.clicked}}
          ><span class="shutter-dot" aria-hidden="true"></span></button>
          {{yield to="next"}}
        </div>
        <p class="viewfinder-hint">{{if
            this.isPhoto
            "Tap for a photo. Hold for a clip."
            "Tap to start a clip, and again to stop."
          }}</p>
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
