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
import { Camera, ImagePlus } from './icons';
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

/** A press longer than this on the shutter records a clip. */
const HOLD_MS = 400;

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
    this.args.onPhoto(await photoOf(video));
  }

  /** Tap for a photo; hold for a clip, until the release. A tap while it records stops it. */
  press = () => {
    this.#pressedAt = Date.now();
    if (!this.isLive) return;
    if (this.isRecording) {
      this.capture.stopRecording();
      return;
    }
    this.#hold = setTimeout(() => {
      this.#hold = undefined;
      if (canRecord()) this.capture.record();
    }, HOLD_MS);
  };

  release = () => {
    if (this.#hold) {
      clearTimeout(this.#hold);
      this.#hold = undefined;
      void this.#photo();
      return;
    }
    if (this.isRecording && Date.now() - this.#pressedAt > HOLD_MS)
      this.capture.stopRecording();
  };

  /** A click with no press before it: the keyboard (Enter or Space). */
  clicked = () => {
    if (Date.now() - this.#pressedAt < 1000) return;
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
        <button
          type="button"
          class="shutter {{if this.isRecording 'is-recording'}}"
          aria-label={{if this.isRecording "Stop the clip" "Take photo"}}
          data-testid="shutter"
          disabled={{if this.isLive false true}}
          {{hold this.press this.release}}
          {{on "click" this.clicked}}
        ><span class="shutter-dot" aria-hidden="true"></span></button>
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
