import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { registerDestructor } from '@ember/destroyable';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { service } from '@ember/service';
import type RouterService from '@ember/routing/router-service';
import type StudioCaptureService from '../app/services/studio-capture';
import type Owner from '@ember/owner';
import { buildWaiter } from '@ember/test-waiters';
import { isDestroying } from '@ember/destroyable';
import { modifier } from 'ember-modifier';
import { shellCapture } from '@ember-joinery/primitives/shell';
import { machine } from '@switchyard-ts/ember';
import Dictate from './dictate';
import { Reorder, moved, reorderHandle } from './reorder';
import { AskView, TellPhases, type TellPhaseId } from './tell-phases';
import { CaptureSteps, type CaptureFacts } from './capture-steps';
import {
  ButtonGroup,
  Icon,
  RailAction,
  RailButton,
  RailTabs,
  ShellModalItems,
  Toaster,
  ToggleGroup,
  toastsFor,
} from '@ember-joinery/ember';
import { Render, type ActionHandler } from '@ember-marquetry/ember';
import type { Spec } from '@ember-marquetry/core';
import {
  Chat,
  ChatSession,
  Livery,
  toSpec,
  VoiceButton,
  type ChatConnection,
} from '@foreman-ts/ember';
import type {
  SpeechToText,
  Transcriber,
  VoiceSession,
} from '@foreman-ts/voice';
import type { LikeDetail } from './ask/catalog';
import { ASK_LIVERY } from './ask/livery';
import { openMic, openMicSpeech } from './ask/open-mic';
import { askRegistry, catalog as askCatalog, photosOf } from './ask/registry';
import {
  INTERVIEWER,
  interviewRoom,
  type Interview,
  type Like,
} from './interview-types';
import CaptureCamera, { bindShutter } from './capture-camera';
import CafePicker from './cafe-picker';
import { hold } from './hold';
import { igTakes } from '../server/ig-publish';
import { cleanFillers, fillerNote } from '../server/fillers';
import type { Check, Edit } from '../server/voice-checks';
import type { CafeSummary, PostFields } from '../server/posts-store';
import { listOf } from '../app/utils/format';
import type { PostResult, StudioPostDetail } from './types';
import {
  ArrowRight,
  ArrowUp,
  Camera,
  Check as CheckMark,
  ChevronLeft,
  Circle,
  Clock,
  FileText,
  ImagePlus,
  MessageSquare,
  Mic,
  Pencil,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from './icons';

export type PolishAnswer =
  | {
      ok: true;
      caption: string;
      story: string;
      edits: (Edit & { revertible: boolean })[];
      checks: Check[];
      tone: { sounds_like_joe: boolean; notes: string[] };
    }
  | { ok: false; message: string };

/** What the polish works from: the words, and in the Direct phase a direction and a version. */
export interface PolishRequest {
  transcript?: string;
  direction?: string;
  previous?: { caption: string; story: string };
  /** The likes that Joe keeps. The server uses only the recorded ones. */
  interview?: Interview;
}

/** The Foreman session of the interview of the draft (SERVER-NOTES.md of the Ask design). */
export interface InterviewLink {
  connection: ChatConnection;
  /** The id of the user: the author of the user turns. */
  user: string;
  /** Closes the connection when the page goes away. */
  close?: () => void;
}

/** A spoken direction, as text. */
export type DirectAnswer =
  { ok: true; text: string } | { ok: false; message: string };

/** The most questions of the Interviewer for one draft. */
const MAX_QUESTIONS = 3;
/** The labels of the open mic, for each state of the voice machine. */
const MIC_LABELS = {
  idle: 'Start a recording',
  connecting: 'Opening the mic',
  listening: 'Stop listening',
  thinking: 'Writing it down',
  speaking: 'Stop listening',
  error: 'Try again',
};

/** A like that the `record_like` tool gave back. */
const isLike = (value: unknown): value is Like =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Like).id === 'string' &&
  typeof (value as Like).text === 'string';

/** How Joe gave an answer in the Ask phase. */
type AnswerHow = 'tapped' | 'said' | 'typed';

/** A line of the interview: a question of Claude, or an answer of Joe. */
interface AskLine {
  mine: boolean;
  who: string;
  text: string;
  /** "Claude: …" or "You · typed: …", for the harness. */
  label: string;
  /** The spec of the question that Joe answers now. Null for the lines before it. */
  question: Spec | null;
}

/** The text of a question. */
function questionText(spec: Spec): string {
  for (const element of Object.values(spec.elements))
    if (element.type === 'PhotoQuestion') {
      const { question } = element.props as { question?: unknown };
      return typeof question === 'string' ? question : '';
    }
  return '';
}

/** The questions of the server, made once for each part: a chip tap starts `like`. */
const questionOf = new WeakMap<object, Spec | null>();
function asQuestion(part: Record<string, unknown>): Spec | null {
  if (!questionOf.has(part)) {
    const spec = toSpec(part);
    const elements = Object.entries(spec?.elements ?? {});
    questionOf.set(
      part,
      spec && elements.some(([, e]) => e.type === 'PhotoQuestion')
        ? {
            ...spec,
            elements: Object.fromEntries(
              elements.map(([id, e]) => [
                id,
                e.type === 'PhotoQuestion' || e.type === 'LikeChips'
                  ? { ...e, on: { like: { action: 'like' } } }
                  : e,
              ]),
            ),
          }
        : null,
    );
  }
  return questionOf.get(part) ?? null;
}

/** The directions that a tap gives in the Direct phase. */
const QUICK = ['More lively', 'Shorter', 'More on the coffee', 'Less formal'];

/** One step of the publish: still at work, done, or refused. */
export type PublishAnswer =
  | { ok: true; working: true }
  | { ok: true; post: StudioPostDetail }
  | { ok: false; message: string };

interface Signature {
  Args: {
    post: StudioPostDetail;
    onSearchCafes: (q: string) => Promise<CafeSummary[]>;
    onCafe: (id: string | null) => Promise<PostResult>;
    onNewCafe: (name: string) => Promise<PostResult>;
    /** Uploads a photo or a clip, and records it. */
    onMedia: (file: Blob, kind: 'photo' | 'video') => Promise<PostResult>;
    /** Uploads a voice take, and records it. */
    onVoice: (take: Blob) => Promise<PostResult>;
    onTranscribe: (narrationId: string) => Promise<PostResult>;
    /** Saves a correction of what a take said. */
    onTranscript?: (narrationId: string, text: string) => Promise<PostResult>;
    onPolish: (input: PolishRequest) => Promise<PolishAnswer>;
    /** Turns a spoken direction into text (the Direct phase, and the answers of Ask). */
    onDirect?: (take: Blob) => Promise<DirectAnswer>;
    /** The interview of the draft. Without it, no Ask phase and no open mic. */
    interview?: InterviewLink;
    /** Makes the speech to text of the open mic from a transcriber. Default: `openMicSpeech`. */
    speech?: (transcriber: Transcriber) => SpeechToText;
    /** How long Ask waits for the Interviewer, in ms. Default: 45 s. */
    patience?: number;
    /** The step that shows first. `tell` is the Interview of a post that exists. Default: Shoot. */
    step?: string;
    /** Deletes a photo or a clip of the post. Without it, no remove. */
    onRemoveMedia?: (id: string) => Promise<PostResult>;
    /** Saves a new order of the photos: the ids of all of them. With it, a slide can be dragged. */
    onOrder?: (ids: string[]) => Promise<PostResult>;
    /** How long Undo shows before a removed shot is deleted. Default 5 s. */
    undoMs?: number;
    onSave: (fields: Partial<PostFields>) => Promise<PostResult>;
    onPublish: () => Promise<PublishAnswer>;
    /** The wait between two publish steps. Default 3 s. */
    pollMs?: number;
    /** The seconds before the Post step posts on its own. Default 5; 0 posts at once. */
    countdown?: number;
    /** Deletes the draft, then leaves the page. Without it, no Delete. */
    onDelete?: () => Promise<{ ok: true } | { ok: false; message: string }>;
    /** "Post later": sets the time of the runner (ISO 8601), or null. Without it, no "Post later". */
    onSchedule?: (at: string | null) => Promise<PostResult>;
  };
}

const MIC_OFF =
  'Allow the microphone in your browser settings, then try again.';
/** The ratings, as the cups of the site: the label is what a screen reader says. */
const RATINGS = ['1', '2', '3', '4', '5', '5+'];
const cupsLabel = (r: string) => `${r} ${r === '1' ? 'cup' : 'cups'}`;
/** What the site needs before a publish (server/studio-api.ts). */
const BLOCKERS = ['title', 'cafe', 'rating'];
const TAG = '#worldcoffeetour';

type Step = 'shoot' | 'tell' | 'post';
const STEPS: { id: Step; name: string }[] = [
  { id: 'shoot', name: 'Shoot' },
  { id: 'tell', name: 'Rate and tell' },
  { id: 'post', name: 'Post' },
];
/** The steps as the tabs of the rail (the iPhone Duo): a short name and an icon. */
const RAIL_STEPS = [
  { id: 'shoot', label: 'Shoot', icon: Camera },
  { id: 'tell', label: 'Talk', icon: Mic },
  { id: 'post', label: 'Post', icon: Send },
];

const waiter = buildWaiter('capture-page');

/** An hour from now, on the hour, as the value of a datetime-local input. */
function laterDefault(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

/** The caption with the tour's hashtag: the post always carries it once. */
const tagged = (caption: string) =>
  new RegExp(`${TAG}\\b`, 'i').test(caption)
    ? caption
    : `${caption.trimEnd()} ${TAG}`.trim();

const slugOf = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const STATUS = {
  uploaded: 'Uploaded',
  transcribed: 'Transcribed',
  failed: 'Failed',
};

const SAVED = 'Saved.';

/**
 * The cafe capture: the camera takes photos, clips and voice takes; the narration becomes a
 * caption and a story in Joe's voice; one button posts it to Instagram and to the site.
 */
export default class CapturePage extends Component<Signature> {
  @service('studio-capture') declare capture: StudioCaptureService;
  @service declare router: RouterService;
  @tracked post: StudioPostDetail;
  /** The uploads that are not done yet: one at a time, in order. */
  @tracked uploads: {
    name: string;
    failed: boolean;
    retry: () => void;
    drop: () => void;
    dropLabel: string;
  }[] = [];
  @tracked message = '';
  @tracked polish: Extract<PolishAnswer, { ok: true }> | null = null;
  @tracked rejected: number[] = [];
  @tracked caption: string;
  @tracked story: string;
  @tracked rating: string;
  @tracked busy = false;
  @tracked polishing = false;
  /** The seconds since the polish started: its timer and its steps. */
  @tracked polishSeconds = 0;
  #polishTimer: ReturnType<typeof setInterval> | undefined;
  /** The level meter of the microphone while Joe talks: it moves the bars. */
  #meter: { stop: () => void } | null = null;
  #waveEl: HTMLElement | null = null;
  /** The takes that show as they were said, with their fillers. */
  @tracked putBack: string[] = [];
  /** Each version of the caption and the story, and the direction that made it. */
  @tracked versions: {
    caption: string;
    story: string;
    direction: string | null;
  }[] = [];
  /** The shots that are removed, but can still come back with Undo. */
  @tracked hidden: string[] = [];
  @tracked removing: { id: string; name: string } | null = null;
  /** Delete was tapped once: the next tap deletes the draft. */
  @tracked confirmingDelete = false;
  #undoTimer: ReturnType<typeof setTimeout> | undefined;
  @tracked published: boolean;
  /** The steps as a chart: a step opens only when the capture has what the step needs. */
  flow = machine(this, new CaptureSteps(() => this.facts));
  /** One toast at a time: a hint (a locked step) for 4 s, an error for 8 s. */
  toastOptions = {
    closeButtonAriaLabel: 'Close toast',
    classNames: { toast: 'capture-toast' },
  };

  #hint(text: string) {
    const toasts = toastsFor(this);
    toasts.dismiss();
    toasts.message(text, { duration: 4000, testId: 'capture-lock' });
  }

  /** An error: a toast that goes away, and the line in the step that stays. */
  #fail(text: string) {
    this.message = text;
    const toasts = toastsFor(this);
    toasts.dismiss();
    toasts.error(text, { duration: 8000, testId: 'capture-error' });
  }

  get step(): Step {
    return this.flow.state.value as Step;
  }

  get facts(): CaptureFacts {
    return {
      shots: this.shotCount,
      rated: Boolean(this.rating),
      takes: this.post.narrations.length,
      captioned: Boolean(this.caption.trim()),
    };
  }

  /** Whether a step is locked: its tab is dim. */
  isLocked = (id: string) => this.flow.missingFor(id).length > 0;
  /** The seconds left before the post goes out on its own; null when no countdown runs. */
  @tracked countdown: number | null = null;
  @tracked talking = false;
  @tracked talked = 0;
  @tracked micMessage = '';
  @tracked pickingCafe = false;
  @tracked choosingTime = false;
  @tracked laterAt = laterDefault();
  #queue: Promise<unknown> = Promise.resolve();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #recorder: MediaRecorder | null = null;
  /** The microphone of the Rate and tell step, opened with the step: a hold must not wait. */
  #mic: Promise<MediaStream | null> | null = null;
  #pressedAt = 0;
  #heldFrom = 0;
  /** The user stopped a countdown: the page does not start another one by itself. */
  #waited = false;
  /** The chat with the Interviewer, when the draft has an interview. */
  session: ChatSession | null = null;
  /** The open mic of Talk and Ask, when the draft has an interview. */
  mic: VoiceSession | null = null;
  /** The Marquetry registry of the questions, with the photos of this post. */
  registry = askRegistry((id) => photosOf(this.post.photos)(id));
  askCatalog = askCatalog;
  livery = ASK_LIVERY;
  interviewer = INTERVIEWER;
  micLabels = MIC_LABELS;
  /** The answers of Joe in the Ask phase: `at` is the count of questions when he gave it. */
  @tracked answers: { text: string; how: AnswerHow; at: number }[] = [];
  /** The text in the answer field. */
  @tracked typed = '';
  /** "What you liked" shows in place of the question. */
  /** The ids of the likes that Joe dropped: the polish does not use them. */
  @tracked dropped: string[] = [];

  // The page keeps its own copy of the post: the template keys it by post id (capture.gts).
  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);
    this.post = args.post;
    this.caption = args.post.caption;
    this.story = args.post.story ?? '';
    this.rating = args.post.rating ?? '';
    this.published = Boolean(args.post.instagram.media);
    // What you liked has no mic: when it opens (by a tap, or at the end of the interview), the
    // open mic closes.
    registerDestructor(
      this,
      this.tell.subscribe((tell) => {
        if (tell.matches(AskView.Liked)) this.mic?.cancel();
      }),
    );
    if (args.interview) {
      this.session = ChatSession.for(this, {
        id: interviewRoom(args.post.id),
        user: { id: args.interview.user, name: 'Joe' },
        connection: this.#heard(args.interview.connection),
        agents: [{ id: INTERVIEWER, name: 'Claude' }],
      });
      this.mic = openMic(
        (args.speech ?? openMicSpeech)(this.#transcriber),
        this.#clip,
      );
    }
  }

  willDestroy() {
    toastsFor(this).dismiss();
    super.willDestroy();
    clearTimeout(this.#timer);
    clearInterval(this.#polishTimer);
    this.#meter?.stop();
    // A shot removed just before the page closes is still deleted.
    if (this.removing) void this.#commitRemove();
    if (this.#recorder?.state === 'recording') this.#recorder.stop();
    this.#closeMic();
    this.mic?.cancel();
    this.args.interview?.close?.();
  }

  get steps() {
    const at = STEPS.findIndex((s) => s.id === this.step);
    return STEPS.map((s, i) => ({
      ...s,
      current: s.id === this.step,
      go: () => this.goTo(s.id),
      n: i + 1,
      done: i < at,
    }));
  }

  get isShoot() {
    return this.step === 'shoot';
  }

  get isTell() {
    return this.step === 'tell';
  }

  get isPost() {
    return this.step === 'post';
  }

  get cups() {
    const at = RATINGS.indexOf(this.rating);
    return RATINGS.map((r, i) => ({
      value: r,
      label: cupsLabel(r),
      plus: r === '5+',
      full: at >= 0 && i <= at,
    }));
  }

  get cover(): string | null {
    const first = this.kept[0];
    if (!first) return null;
    return (first.media_type ?? '').startsWith('video/')
      ? first.poster_url
      : first.url;
  }

  /** The photos and clips of the post, with no shot that is removed. */
  get kept() {
    return this.post.photos.filter((m) => !this.hidden.includes(m.id));
  }

  /** What Instagram gets: the items it takes, 10 at most (server/ig-publish.ts). */
  get igSlides() {
    return this.kept
      .filter(igTakes)
      .slice(0, 10)
      .map((m, i) => {
        const clip = (m.media_type ?? '').startsWith('video/');
        return {
          id: m.id,
          src: clip ? m.poster_url : m.url,
          clip,
          first: i === 0,
          grip: `Drag slide ${i + 1}`,
          place: i === 0 ? 'Cover' : String(i + 1),
        };
      });
  }

  get canOrder(): boolean {
    return Boolean(this.args.onOrder) && this.igMany;
  }

  /** The drag of a slide of the Instagram preview. */
  slideDrag = machine(this, new Reorder());
  @tracked slideTarget = -1;
  @tracked slideSaid = '';

  // `slideTarget` is read first: it is the tracked value, and the fields of the machine are not.
  isSlideLifted = (i: number) =>
    this.slideTarget >= 0 && this.slideDrag.from === i;
  isSlideTarget = (i: number) =>
    this.slideTarget === i && this.slideDrag.from !== i;
  slideDragged = () => {
    this.holdOff();
    this.slideTarget = this.slideDrag.to;
  };

  /** Moves a slide. The order shows at once, and goes back when the server refuses it. */
  moveSlide = async (from: number, to: number) => {
    const slides = this.igSlides;
    if (!this.args.onOrder || !slides[from] || !slides[to]) return;
    const before = this.post;
    const ids = before.photos.map((m) => m.id);
    const order = moved(
      ids,
      ids.indexOf(slides[from].id),
      ids.indexOf(slides[to].id),
    );
    this.post = {
      ...before,
      photos: order.map((id) => before.photos.find((m) => m.id === id)!),
    };
    const token = waiter.beginAsync();
    try {
      if (this.#took(await this.args.onOrder(order)))
        this.slideSaid = `Slide ${from + 1} moved to ${to + 1}.`;
      else this.post = before;
    } finally {
      waiter.endAsync(token);
    }
  };

  get igMany(): boolean {
    return this.igSlides.length > 1;
  }

  get igCaption(): string {
    return tagged(this.caption);
  }

  get igPlace(): string {
    const c = this.post.cafe;
    return c ? [c.name, c.city].filter(Boolean).join(', ') : '';
  }

  /** The shots that only the site shows: Instagram does not take their type, or 10 is full. */
  get siteOnly(): string {
    const n = this.kept.length - this.igSlides.length;
    if (n <= 0) return '';
    return `${n} ${n === 1 ? 'shot goes' : 'shots go'} to the site only.`;
  }

  get shotCount(): number {
    return this.kept.length + this.uploads.length;
  }

  get recentShots(): (string | null)[] {
    return this.items.map((i) => i.src ?? null);
  }

  get uploadFailed(): boolean {
    return this.uploads.some((u) => u.failed);
  }

  get cafePlace(): string {
    const c = this.post.cafe;
    if (!c) return 'Find it or add it';
    return [c.city, c.country].filter(Boolean).join(', ') || 'No place yet';
  }

  get rated(): string {
    return this.rating ? cupsLabel(this.rating) : 'No rating yet';
  }

  get talkTime(): string {
    return clock(this.talked);
  }

  goTo = (step: Step) => {
    // A step that is locked does not open: the page says what it still needs.
    if (step !== this.step && !this.flow.go(step)) {
      const needs = this.flow.missingFor(step);
      this.#hint(
        step === 'tell'
          ? 'Take a photo or a clip first.'
          : `To post, add ${listOf(needs)}.`,
      );
      return;
    }
    toastsFor(this).dismiss();
    this.stopCountdown();
    this.pickingCafe = false;
    if (step !== 'tell' && !this.talking) this.#closeMic();
    if (step !== 'tell') this.mic?.cancel();
    if (step === 'tell') this.#openMic();
    if (
      step === 'post' &&
      this.canPublish &&
      !this.#waited &&
      !this.post.publish_at
    )
      this.#startCountdown();
  };

  /** A tab of the rail. A locked step does not open, as with Next. */
  goToTab = (id: string) => {
    const step = STEPS.find((s) => s.id === id);
    if (step) this.goTo(step.id);
  };

  /**
   * Whether the step has the camera or the microphone open. The phone then makes its island
   * larger, and a page cannot see that: the shell must know, so its rail leaves room.
   */
  get captures(): boolean {
    // The microphone is open for the whole Tell step, and for a take that still runs.
    return this.isShoot || this.step === 'tell' || this.talking;
  }

  get captureKind(): 'camera' | 'microphone' {
    return this.isShoot ? 'camera' : 'microphone';
  }

  /** Back in the rail: the same as the Close link of the page. */
  close = () => {
    this.stopCountdown();
    this.capture.leave();
  };

  #section: HTMLElement | null = null;
  section = modifier((element: HTMLElement) => {
    this.#section = element;
    // After the render: a change of step in it is a change of a value that the render read.
    if (this.args.step === 'tell') {
      const token = waiter.beginAsync();
      queueMicrotask(() => {
        waiter.endAsync(token);
        if (this.#section) this.goTo('tell');
      });
    }
    return () => {
      if (this.#section === element) this.#section = null;
    };
  });

  /** The camera of the Shoot step, for the shutter of the rail. Not tracked: events read it. */
  #camera: CaptureCamera | null = null;
  keepCamera = (camera: CaptureCamera | null) => {
    this.#camera = camera;
  };

  /** The shutter of the rail is a shutter of the camera: tap, hold and drag. */
  railShutter = modifier((element: HTMLElement) =>
    bindShutter(element, () => this.#camera, { inStrip: true }),
  );

  /** A click of the rail with no press before it: the keyboard. */
  shoot = () => this.#section?.querySelector<HTMLElement>('.shutter')?.click();

  chooseFiles = () =>
    this.#section
      ?.querySelector<HTMLElement>('.viewfinder input[type="file"]')
      ?.click();

  back = () => {
    const at = STEPS.findIndex((s) => s.id === this.step);
    const before = STEPS[at - 1];
    if (before) this.goTo(before.id);
  };

  get stepLabel(): string {
    const at = STEPS.findIndex((s) => s.id === this.step);
    return `${at + 1} / ${STEPS.length}`;
  }

  get stepName(): string {
    return STEPS.find((s) => s.id === this.step)!.name;
  }

  toggleCafe = () => {
    this.pickingCafe = !this.pickingCafe;
  };

  #openMic() {
    if (this.#mic || typeof navigator === 'undefined') return;
    this.micMessage = '';
    this.#mic = (
      navigator.mediaDevices?.getUserMedia({ audio: true }) ??
      Promise.reject(new Error('This browser has no microphone API.'))
    ).catch(() => {
      this.micMessage = MIC_OFF;
      this.#mic = null;
      return null;
    });
  }

  #closeMic() {
    const mic = this.#mic;
    this.#mic = null;
    void mic?.then((stream) => {
      for (const track of stream?.getTracks() ?? []) track.stop();
    });
  }

  next = () => {
    const at = STEPS.findIndex((s) => s.id === this.step);
    const following = STEPS[at + 1];
    if (following) this.goTo(following.id);
  };

  #startCountdown() {
    const seconds = this.args.countdown ?? 5;
    if (seconds <= 0) {
      void this.publish();
      return;
    }
    this.countdown = seconds;
    const tick = () => {
      if (this.countdown === null) return;
      if (this.countdown <= 1) {
        this.countdown = null;
        void this.publish();
        return;
      }
      this.countdown -= 1;
      this.#timer = setTimeout(tick, 1000);
    };
    this.#timer = setTimeout(tick, 1000);
  }

  stopCountdown = () => {
    clearTimeout(this.#timer);
    this.countdown = null;
  };

  /** "Wait, let me edit": no post on its own until the user taps Publish. */
  holdOff = () => {
    this.#waited = true;
    this.stopCountdown();
  };

  /** The fields of the Post step: a touch in them is an edit. */
  holdOffInside = modifier((element: HTMLElement) => {
    // Safari gives no focus to a button, so the microphone of a field needs the click.
    const events = ['focusin', 'click'] as const;
    for (const type of events) element.addEventListener(type, this.holdOff);
    return () => {
      for (const type of events)
        element.removeEventListener(type, this.holdOff);
    };
  });

  /** Starts a voice take from the microphone. A second tap ("Stop") ends it. */
  /** Hold to talk: the release ends the take. A short tap starts it, and the next tap ends it. */
  pressMic = () => {
    this.#pressedAt = Date.now();
    if (this.talking) this.stopTalking();
    else {
      this.#heldFrom = Date.now();
      void this.talk(true);
    }
  };

  releaseMic = () => {
    if (this.talking && this.#heldFrom && Date.now() - this.#heldFrom > 400)
      this.stopTalking();
    this.#heldFrom = 0;
  };

  /** A click with no press before it: the keyboard. */
  clickMic = () => {
    if (Date.now() - this.#pressedAt < 1000) return;
    this.toggleTalk();
  };

  /** The microphone of the rail: a press starts a take, and the next press stops it. */
  toggleTalk = () => {
    if (this.talking) this.stopTalking();
    else void this.talk();
  };

  /** `held`: a press started the take, so its release can end the take. A click does not. */
  talk = async (held = false) => {
    this.micMessage = '';
    this.#openMic();
    const stream = await this.#mic;
    if (!stream) return;
    const type = ['audio/mp4', 'audio/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    const recorder = new MediaRecorder(
      stream,
      type ? { mimeType: type } : undefined,
    );
    const chunks: Blob[] = [];
    const started = Date.now();
    const timer = setInterval(() => {
      this.talked = Math.floor((Date.now() - started) / 1000);
    }, 250);
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    recorder.addEventListener('stop', () => {
      clearInterval(timer);
      this.#meter?.stop();
      this.#meter = null;
      this.#recorder = null;
      this.talking = false;
      const take = new Blob(chunks, {
        type: recorder.mimeType || type || 'audio/webm',
      });
      if (this.phase === 'direct') void this.#directed(take);
      else void this.#spoke(take);
    });
    recorder.start();
    this.#meter = this.#startMeter(stream);
    this.#recorder = recorder;
    this.talked = 0;
    this.talking = true;
    // Released before the microphone was ready: the hold is over.
    if (held && this.#heldFrom === 0 && Date.now() - this.#pressedAt > 400)
      recorder.stop();
  };

  /** Measures the voice: `--level` (0 to 1) on the bars, about 60 times a second. */
  #startMeter(stream: MediaStream): { stop: () => void } | null {
    try {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let frame = 0;
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += ((v - 128) / 128) ** 2;
        const level = Math.min(1, Math.sqrt(sum / data.length) * 4);
        this.#waveEl?.style.setProperty('--level', level.toFixed(3));
        frame = requestAnimationFrame(tick);
      };
      tick();
      return {
        stop: () => {
          cancelAnimationFrame(frame);
          this.#waveEl?.style.setProperty('--level', '0');
          void context.close();
        },
      };
    } catch {
      // No Web Audio: the bars keep their own beat.
      return null;
    }
  }

  /** The wave of the open mic: `--level` (0 to 1) from the voice session, on each frame. */
  micWave = modifier((element: HTMLElement) => {
    let frame = 0;
    const tick = () => {
      const level = Math.min(1, (this.mic?.amplitude.level() ?? 0) * 4);
      element.style.setProperty('--level', level.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  });

  wave = modifier((element: HTMLElement) => {
    this.#waveEl = element;
    return () => {
      if (this.#waveEl === element) this.#waveEl = null;
    };
  });

  stopTalking = () => {
    this.#recorder?.stop();
  };

  /** A voice take: upload it, then transcribe what is new, with no other tap. Gives its words. */
  async #spoke(take: Blob): Promise<string> {
    const token = waiter.beginAsync();
    try {
      this.busy = true;
      this.message = 'Saving your take…';
      if (!this.#took(await this.args.onVoice(take))) return '';
      for (const n of this.post.narrations.filter((n) => !n.transcript)) {
        this.message = 'Writing down what you said…';
        if (!this.#took(await this.args.onTranscribe(n.id))) return '';
      }
      this.message = '';
      return this.post.narrations.at(-1)?.transcript ?? '';
    } finally {
      this.busy = false;
      waiter.endAsync(token);
    }
  }

  /**
   * The transcriber of the open mic. In Talk a clip is a take; in Ask its words go only to the
   * Interviewer, through the route of the spoken directions.
   */
  #transcriber: Transcriber = {
    transcribe: async (clip) => {
      if (this.phase === 'talk') return this.#spoke(clip);
      const answer = await this.args.onDirect?.(clip);
      if (answer && !answer.ok) this.#fail(answer.message);
      return answer?.ok ? answer.text : '';
    },
  };

  /** The words of a clip. In Talk the take is all (dictation); in Ask they go to the Interviewer. */
  #clip = async (text: string) => {
    if (this.phase !== 'ask' || !this.session) return;
    await this.#answer(text, 'said');
  };

  /** The phases of the Talk step, with the interview inside Ask. The phase bar shows its tabs. */
  tell = machine(
    this,
    new TellPhases(
      () => ({
        interview: Boolean(this.session),
        questions: this.questions.length,
        answered: this.interviewerAnswered,
        last: !this.canAskMore,
        replies: this.replies,
        running: Boolean(this.session?.agentsHoldTurn),
        versions: this.versions.length,
      }),
      this.args.patience,
    ),
  );

  get phase(): TellPhaseId {
    return this.tell.id;
  }

  /**
   * The messages that wait for the end of a turn of Claude, the first one first. Foreman refuses
   * a message during a turn, and a question shows before its turn ends.
   */
  #held: (() => void)[] = [];

  /** Each change of the feed of the interview is an event of the phases. */
  #heard(inner: ChatConnection): ChatConnection {
    const heard = () => {
      if (!this.session?.agentsHoldTurn) this.#held.shift()?.();
      if (this.tell.can.heard) this.tell.heard();
    };
    return {
      send: async (command) => {
        if (command.type === 'message' && this.session?.agentsHoldTurn)
          await new Promise<void>((go) => this.#held.push(go));
        return inner.send(command);
      },
      connect: (sink) =>
        inner.connect({
          ...sink,
          event: (raw) => (sink.event(raw), heard()),
          resource: (raw) => (sink.resource(raw), heard()),
        }),
    };
  }

  /** Asks the Interviewer for a question. A refusal of the server shows in Ask. */
  #ask = async (text: string) => {
    this.tell.request();
    await this.session?.send(text);
    const refused = this.session?.commandError;
    if (refused && this.tell.can.fail) this.tell.fail(refused);
  };

  /** Ask starts: the Interviewer reads the takes and the photos, and asks its first question. */
  startAsk = () => {
    if (!this.session || this.isAskPhase || !this.tell.go('ask')) return;
    if (this.questions.length) this.tell.heard();
    else void this.#ask('Ask me.');
  };

  /** Try again, after the Interviewer did not answer. */
  retryAsk = () => {
    this.tell.retry();
    void this.#ask(this.questions.length ? 'Next question.' : 'Ask me.');
  };

  get askFailed(): boolean {
    return this.tell.matches(AskView.Failed);
  }

  /** The questions of the Interviewer, the first one first. */
  get questions(): Spec[] {
    // `turns`, not `path`: the feed gives no user turn, so the path from the root is empty.
    return (this.session?.turns ?? []).flatMap((turn) =>
      turn.author === 'agent'
        ? turn.messages.flatMap((m) =>
            m.parts.flatMap((part) => {
              const spec = part.type === 'ui' ? asQuestion(part.spec) : null;
              return spec ? [spec] : [];
            }),
          )
        : [],
    );
  }

  get question(): Spec | null {
    return this.questions.at(-1) ?? null;
  }

  get askCount(): string {
    return `Question ${this.questions.length} of ${MAX_QUESTIONS}`;
  }

  /** The likes that the Interviewer recorded: those of the draft, then those of this chat. */
  get likes(): Like[] {
    const byId = new Map<string, Like>();
    for (const like of this.post.interview?.likes ?? [])
      byId.set(like.id, like);
    for (const turn of this.session?.turns ?? [])
      for (const call of turn.toolCalls)
        if (call.name === 'record_like' && isLike(call.result))
          byId.set(call.result.id, call.result);
    return [...byId.values()].filter((l) => !this.dropped.includes(l.id));
  }

  /** The likes of "What you liked": how Joe gave each one, and its photo. */
  get likedItems() {
    const photoOf = photosOf(this.post.photos);
    return this.likes.map((like) => {
      const photo = like.photoId ? photoOf(like.photoId) : undefined;
      const how = like.via === 'tap' ? 'TAPPED' : 'SAID';
      return {
        ...like,
        src: photo?.src ?? null,
        mark: photo ? `${how} · ${photo.name.toUpperCase()}` : how,
      };
    });
  }

  dropLike = (id: string) => (this.dropped = [...this.dropped, id]);

  /** The count of answers of the Interviewer that ended. */
  get replies(): number {
    return (this.session?.turns ?? []).filter(
      (turn) => turn.author === 'agent' && turn.state === 'done',
    ).length;
  }

  /** What the line of Claude says while Claude works. */
  get thinkingText(): string {
    return this.tell.matches(AskView.Thinking)
      ? 'Taking a sip…'
      : 'Brewing a question…';
  }

  /** The Interviewer answered with no new question: it has no more to ask. */
  get interviewerDone(): boolean {
    return this.questions.length > 0 && this.interviewerAnswered;
  }

  /** The last turn is an answer of the Interviewer that ended, with no question in it. */
  get interviewerAnswered(): boolean {
    const last = this.session?.turns.at(-1);
    return (
      last?.author === 'agent' &&
      last.state === 'done' &&
      !last.messages.some((m) =>
        m.parts.some((p) => p.type === 'ui' && asQuestion(p.spec)),
      )
    );
  }

  get canAskMore(): boolean {
    return this.questions.length < MAX_QUESTIONS;
  }

  get isLikedView(): boolean {
    return this.tell.matches(AskView.Liked);
  }

  get isQuestionView(): boolean {
    return this.isAskPhase && !this.isLikedView;
  }

  /** One more question, after "What you liked". */
  oneMore = () => void this.#ask('One more question.');

  /** What the polish gets from the interview. */
  get interview(): Interview {
    return {
      likes: this.likes,
      asked: Math.max(this.post.interview?.asked ?? 0, this.questions.length),
    };
  }

  /** The actions of the questions: a chip tap goes to the Interviewer as Joe's answer. */
  askActions: Record<string, ActionHandler> = {
    like: (_params, { detail }) => {
      const { text, kind } = detail as LikeDetail;
      void this.#answer(
        text,
        'tapped',
        `${kind === 'dislike' ? 'Dislike' : 'Like'}: ${text}`,
      );
    },
  };

  /** An answer of Joe: a line of the log, then the message to the Interviewer. */
  #answer = async (text: string, how: AnswerHow, message = text) => {
    this.answers = [...this.answers, { text, how, at: this.questions.length }];
    if (this.tell.can.answer) this.tell.answer();
    await this.session?.send(message);
    if (this.session?.commandError && this.tell.can.refused)
      this.tell.refused();
  };

  type = (event: Event) =>
    (this.typed = (event.target as HTMLInputElement).value);

  /** The typed answer goes to the Interviewer. */
  sendTyped = (event: Event) => {
    event.preventDefault();
    const text = this.typed.trim();
    if (!text) return;
    this.typed = '';
    void this.#answer(text, 'typed');
  };

  /** The interview in order: each question of Claude, then the answers that Joe gave to it. */
  get askLog(): AskLine[] {
    const mine = (at: number): AskLine[] =>
      this.answers
        .filter((answer) => answer.at === at)
        .map(({ text, how }) => ({
          mine: true,
          who: `You · ${how}`,
          text,
          label: `You · ${how}: ${text}`,
          question: null,
        }));
    const questions = this.questions;
    return [
      ...mine(0),
      ...questions.flatMap((spec, i) => {
        const text = questionText(spec);
        return [
          {
            mine: false,
            who: 'Claude',
            text,
            label: `Claude: ${text}`,
            question: i === questions.length - 1 ? spec : null,
          },
          ...mine(i + 1),
        ];
      }),
    ];
  }

  /** A new line of the log comes into view above the answer field. */
  showNewest = modifier(
    (element: HTMLElement, [lines, thinking]: [number, boolean]) => {
      // The modifier runs again only for the values that it reads.
      if (!lines && !thinking) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      element.scrollIntoView({
        block: 'end',
        behavior: still ? 'auto' : 'smooth',
      });
    },
  );

  /** The bars of the wave of the open mic. */
  bars = Array.from({ length: 12 });

  /** The caption and the story show in Suggest and Direct. */
  get hasScript() {
    return this.phase === 'suggest' || this.phase === 'direct';
  }

  get isAskPhase() {
    return this.phase === 'ask';
  }

  /** The open mic shows in Talk and Ask when the draft has an interview. */
  get hasOpenMic(): boolean {
    return Boolean(this.mic) && (this.phase === 'talk' || this.isQuestionView);
  }

  get listening(): boolean {
    return this.mic?.state === 'listening';
  }

  get micText(): string {
    if (this.phase === 'ask')
      return this.listening
        ? 'Listening. Answer out loud, or tap what is true.'
        : 'Tap to answer out loud, or tap what is true.';
    return this.listening
      ? 'Listening. Tap to stop.'
      : 'Tap to talk, or write it yourself.';
  }

  get nextLabel(): string {
    return this.canAskMore && !this.interviewerDone
      ? 'Next question'
      : 'See what you liked';
  }

  /** Skip: the copy now, from the takes and the likes so far. */
  skip = () => void this.runPolish();

  nextQuestion = () => {
    if (this.nextLabel === 'Next question')
      return void this.#ask('Next question.');
    this.tell.liked();
    this.mic?.cancel();
  };

  /** A spoken direction: its text, then a new version. The audio is not a take. */
  async #directed(take: Blob) {
    const token = waiter.beginAsync();
    try {
      if (!this.args.onDirect) return;
      this.message = 'Writing down your direction…';
      const answer = await this.args.onDirect(take);
      this.message = '';
      if (!answer.ok) {
        this.#fail(answer.message);
        return;
      }
      if (answer.text.trim()) await this.direct(answer.text.trim());
    } finally {
      waiter.endAsync(token);
    }
  }

  /** The items of the strip, with what Instagram takes (10 at most). A removed shot is gone. */
  get items() {
    let onIg = 0;
    return this.kept.map((m, i) => {
      const clip = (m.media_type ?? '').startsWith('video/');
      const ig = igTakes(m) && ++onIg <= 10;
      const name = `${clip ? 'Clip' : 'Photo'} ${i + 1}`;
      return {
        id: m.id,
        name,
        remove: `Remove ${name.toLowerCase()}`,
        label: `${name}${ig ? '' : ', site only'}`,
        src: clip ? m.poster_url : m.url,
        clip,
      };
    });
  }

  get canRemove(): boolean {
    return Boolean(this.args.onRemoveMedia);
  }

  /** Removes a shot from the strip; it is deleted when Undo goes away. */
  removeShot = (id: string, name: string) => {
    if (this.removing) void this.#commitRemove();
    this.hidden = [...this.hidden, id];
    this.removing = { id, name };
    this.#undoTimer = setTimeout(
      () => void this.#commitRemove(),
      this.args.undoMs ?? 5000,
    );
  };

  undo = () => {
    clearTimeout(this.#undoTimer);
    const id = this.removing?.id;
    this.removing = null;
    this.hidden = this.hidden.filter((h) => h !== id);
  };

  /** The deletes that run now: false when the server refused one. */
  #removal: Promise<boolean> | null = null;

  /** Deletes the removed shot now, with no more Undo. A publish waits for it. */
  #commitRemove(): Promise<boolean> {
    clearTimeout(this.#undoTimer);
    const pending = this.removing;
    if (pending && this.args.onRemoveMedia) {
      this.removing = null;
      const removal = Promise.all([
        this.#removal,
        this.#remove(pending, this.args.onRemoveMedia),
      ])
        .then((deleted) => !deleted.includes(false))
        .finally(() => {
          if (this.#removal === removal) this.#removal = null;
        });
      this.#removal = removal;
    }
    return this.#removal ?? Promise.resolve(true);
  }

  async #remove(
    { id, name }: { id: string; name: string },
    send: (id: string) => Promise<PostResult>,
  ) {
    const token = waiter.beginAsync();
    try {
      const result = await send(id);
      if (result.ok) return this.#took(result);
      // The shot is back in the post: no countdown may send it.
      this.holdOff();
      this.#fail(`${name} is still in the post. ${result.message}`);
      return false;
    } finally {
      // Deleted, or refused: then the shot shows again, with the reason.
      if (!isDestroying(this))
        this.hidden = this.hidden.filter((h) => h !== id);
      waiter.endAsync(token);
    }
  }

  get counts(): string {
    const clips = this.kept.filter((m) =>
      (m.media_type ?? '').startsWith('video/'),
    ).length;
    const photos = this.kept.length - clips;
    const takes = this.post.narrations.length;
    return `${photos} photos · ${clips} clips · ${takes} voice ${takes === 1 ? 'take' : 'takes'}`;
  }

  /** The takes, each with its words: the fillers out, unless Joe put them back. */
  get takes() {
    return this.post.narrations.map((n, i) => {
      const raw = n.transcript ?? '';
      const asSaid = this.putBack.includes(n.id);
      const cleaned = cleanFillers(raw);
      return {
        ...n,
        n: i + 1,
        length: n.duration_seconds ? clock(n.duration_seconds) : null,
        state: STATUS[n.status],
        canTranscribe: n.status !== 'transcribed',
        words: asSaid ? raw : cleaned.text,
        fillers: asSaid ? '' : fillerNote(cleaned.removed),
      };
    });
  }

  /** The words of all the takes: what the suggestion works from. */
  get words(): string {
    return this.takes
      .map((t) => t.words.trim())
      .filter(Boolean)
      .join('\n\n');
  }

  get canPolish(): boolean {
    return !this.busy && !this.polishing && Boolean(this.words);
  }

  put = (id: string) => (this.putBack = [...this.putBack, id]);

  get phases() {
    return this.tell.tabs;
  }

  get isTalkPhase() {
    return this.phase === 'talk';
  }

  get isSuggestPhase() {
    return this.phase === 'suggest';
  }

  get isDirectPhase() {
    return this.phase === 'direct';
  }

  /** The hold mic: Talk with no interview, and Direct. Ask has the open mic only. */
  get hasMic() {
    return this.phase !== 'ask';
  }

  /** Suggest has no card: each text field has its own microphone (studio/dictate.gts). */
  get hasMicCard() {
    return this.hasMic && !this.isSuggestPhase;
  }

  /** The words of a recording, for the microphone of a text field. */
  speech = (take: Blob): Promise<DirectAnswer> =>
    this.args.onDirect?.(take) ??
    Promise.resolve({
      ok: false,
      message: 'Dictation is off on this server.',
    });

  /** What the mic that Joe holds says, for the phase. */
  get holdHint(): string {
    if (this.isDirectPhase)
      return 'Hold and say what to change, or tap a direction.';
    return 'Hold to talk, or tap to start and stop.';
  }

  get micOff() {
    return this.busy || !this.hasMic;
  }

  get quick() {
    const last = this.versions.at(-1)?.direction;
    return QUICK.map((label) => ({ label, on: label === last }));
  }

  /** The direction that made the version that shows, as Joe said it. */
  get lastDirection(): string | null {
    return this.versions.at(-1)?.direction ?? null;
  }

  get versionLabel(): string {
    return `Version ${this.versions.length}`;
  }

  get canGoBack(): boolean {
    return this.versions.length > 1;
  }

  get backLabel(): string {
    return `Back to version ${this.versions.length - 1}`;
  }

  giveDirection = () => this.goPhase('direct');

  askDelete = () => (this.confirmingDelete = true);

  keep = () => (this.confirmingDelete = false);

  deletePost = async () => {
    this.confirmingDelete = false;
    const answer = await this.args.onDelete?.();
    if (answer && !answer.ok) this.#fail(answer.message);
  };

  goPhase = (phase: TellPhaseId) => {
    if (phase === 'ask') return this.startAsk();
    // The open mic is for Talk and Ask only.
    if (phase !== 'talk') this.mic?.cancel();
    this.tell.go(phase);
  };

  /** The caption and the story with no polish: the user writes them. */
  writeIt = () => this.goPhase('suggest');

  backVersion = () => {
    if (this.versions.length < 2) return;
    this.versions = this.versions.slice(0, -1);
    const last = this.versions.at(-1)!;
    this.caption = last.caption;
    this.story = last.story;
  };

  /** A correction of what a take said: saved when the box loses the focus. */
  #correcting: Promise<unknown> = Promise.resolve();
  correct = (id: string, event: Event) => {
    const text = (event.target as HTMLTextAreaElement).value;
    const save = this.args.onTranscript?.(id, text);
    if (!save) return;
    this.#correcting = save.then((result) => this.#took(result));
  };

  get edits() {
    const photoOf = photosOf(this.post.photos);
    return (this.polish?.edits ?? []).map((e, i) => {
      const photo = e.photoId ? photoOf(e.photoId) : undefined;
      return {
        ...e,
        i,
        n: i + 1,
        rejected: this.rejected.includes(i),
        /** A line from an answer of the Ask phase: "ASK · CORTADO". */
        ask: e.source === 'ask',
        mark: photo ? `ASK · ${photo.name.toUpperCase()}` : 'ASK',
      };
    });
  }

  /** Takes out a line that came from an answer, and drops its like. */
  dropEdit = (i: number) => {
    const likeId = this.polish?.edits[i]?.likeId;
    this.reject(i);
    if (likeId) this.dropLike(likeId);
  };

  /** The failed checks and the tone notes of the polish. */
  get notes(): string[] {
    if (!this.polish) return [];
    return [
      ...this.polish.checks.filter((c) => !c.ok).map((c) => c.detail),
      ...this.polish.tone.notes,
    ];
  }

  /** What the site still needs. The title comes from the cafe, and Publish saves the text. */
  get missing(): string[] {
    const cafe = Boolean(this.post.cafe?.name);
    return [
      ...this.post.needs
        .filter((n) => BLOCKERS.includes(n) && !(n === 'title' && cafe))
        .map((n) => `a ${n}`),
      ...(this.caption.trim() ? [] : ['a caption']),
      ...(this.kept.length ? [] : ['a photo']),
    ];
  }

  /** Why Publish waits for the shots: a post must not go out without one of them. */
  get uploadNote(): string {
    const shots = (n: number) => `${n} ${n === 1 ? 'shot' : 'shots'}`;
    const failed = this.uploads.filter((u) => u.failed).length;
    const them = (n: number) => (n === 1 ? 'it' : 'them');
    if (failed)
      return `${shots(failed)} did not upload. Go back to Shoot to try ${them(failed)} again or remove ${them(failed)}.`;
    const n = this.uploads.length;
    return n
      ? `${shots(n)} ${n === 1 ? 'is' : 'are'} still uploading. You can publish when ${n === 1 ? 'it finishes' : 'they finish'}.`
      : '';
  }

  get canPublish(): boolean {
    return (
      this.post.can.publish &&
      !this.busy &&
      !this.published &&
      !this.polishing &&
      this.uploads.length === 0 &&
      this.missing.length === 0
    );
  }

  get status(): string {
    if (this.uploadNote && !this.busy && !this.published)
      return this.message === SAVED
        ? `${SAVED} ${this.uploadNote}`
        : this.uploadNote;
    if (this.message) return this.message;
    if (this.countdown !== null)
      return `Posts to Instagram and the site in ${this.countdown} s.`;
    if (this.post.publish_error)
      return `The post did not go out: ${this.post.publish_error}`;
    if (this.post.publish_at)
      return `Goes out within 15 minutes of ${new Date(this.post.publish_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`;
    if (this.published)
      return 'Posted to Instagram and to worldcoffeetour.com.';
    // The server checks again; this only explains the disabled buttons.
    if (!this.post.can.publish)
      return 'Only the author of this post or an owner can publish it.';
    if (this.missing.length)
      return `Before you publish, add ${listOf(this.missing)}.`;
    return 'Ready to publish. You cannot undo an Instagram post.';
  }

  #took(result: PostResult): boolean {
    if (result.ok) {
      this.post = result.post;
      return true;
    }
    this.#fail(result.message);
    return false;
  }

  /** Puts an upload in the queue: one at a time, so the strip keeps the order of the shots. */
  #enqueue(name: string, send: () => Promise<PostResult>) {
    const item = {
      name,
      failed: false,
      retry: () => {
        item.drop();
        this.#enqueue(name, send);
      },
      drop: () => {
        this.uploads = this.uploads.filter((u) => u.drop !== item.drop);
        this.message = '';
      },
      dropLabel: `Remove the failed ${name.toLowerCase()}`,
    };
    this.uploads = [...this.uploads, item];
    // A shot that comes in during the countdown: Joe must see it before the post goes out.
    if (this.countdown !== null) this.holdOff();
    this.#queue = this.#queue.then(async () => {
      const result = await send().catch((error: unknown): PostResult => ({
        ok: false,
        message: (error as Error).message,
      }));
      if (this.#took(result))
        this.uploads = this.uploads.filter((u) => u !== item);
      else
        this.uploads = this.uploads.map((u) =>
          u === item ? { ...u, failed: true } : u,
        );
    });
  }

  photo = (photo: Blob) =>
    this.#enqueue('Photo', () => this.args.onMedia(photo, 'photo'));

  clip = (clip: Blob) =>
    this.#enqueue('Clip', () => this.args.onMedia(clip, 'video'));

  voice = (take: Blob) =>
    this.#enqueue('Voice take', () => this.args.onVoice(take));

  files = (files: File[]) => {
    for (const file of files)
      if (file.type.startsWith('video/')) this.clip(file);
      else this.photo(file);
  };

  transcribe = async (id: string) => {
    this.message = '';
    this.#took(await this.args.onTranscribe(id));
  };

  /** Phase 2: a caption and a story from the words. */
  runPolish = () =>
    this.#polishWith(
      {
        transcript: this.words,
        ...(this.session ? { interview: this.interview } : {}),
      },
      null,
    );

  /** Phase 3: a new version from the one that shows, as Joe directs. */
  direct = (direction: string) =>
    this.#polishWith(
      {
        transcript: this.words,
        direction,
        previous: { caption: this.caption, story: this.story },
        ...(this.session ? { interview: this.interview } : {}),
      },
      direction,
    );

  /**
   * The steps of the polish, for the card that shows while it works. The server does not report
   * its progress: the reviews are read in the first seconds, then the model writes.
   */
  get polishSteps() {
    const read = this.polishSeconds >= 2;
    return [
      { label: 'Reading your latest reviews', done: read, now: !read },
      { label: 'Writing the caption and story', done: false, now: read },
      { label: 'Checking the tone', done: false, now: false },
    ];
  }

  get polishClock(): string {
    return clock(this.polishSeconds);
  }

  async #polishWith(input: PolishRequest, direction: string | null) {
    this.polishing = true;
    this.polishSeconds = 0;
    const started = Date.now();
    clearInterval(this.#polishTimer);
    this.#polishTimer = setInterval(() => {
      this.polishSeconds = Math.floor((Date.now() - started) / 1000);
    }, 500);
    this.message = 'Polishing in your voice. This takes up to a minute.';
    await this.#correcting;
    const answer = await this.args.onPolish(input).finally(() => {
      this.polishing = false;
      clearInterval(this.#polishTimer);
    });
    this.message = '';
    if (!answer.ok) {
      this.#fail(answer.message);
      return;
    }
    this.polish = answer;
    this.rejected = [];
    this.caption = answer.caption;
    this.story = answer.story;
    this.versions = [
      ...this.versions,
      { caption: answer.caption, story: answer.story, direction },
    ];
    if (this.phase === 'talk' || this.phase === 'ask') this.goPhase('suggest');
  }

  /** Puts the spoken words of an edit back in the caption or the story. */
  reject = (i: number) => {
    const edit = this.polish?.edits[i];
    if (!edit) return;
    if (this.caption.includes(edit.after))
      this.caption = this.caption.replace(edit.after, edit.before);
    else this.story = this.story.replace(edit.after, edit.before);
    this.rejected = [...this.rejected, i];
  };

  setCaption = (event: Event) => {
    this.caption = (event.target as HTMLTextAreaElement).value;
  };

  setStory = (event: Event) => {
    this.story = (event.target as HTMLTextAreaElement).value;
  };

  /** A tap on a rating saves it at once. */
  setRating = async (value: string) => {
    if (!value || value === this.rating) return;
    this.rating = value;
    this.message = '';
    this.#took(await this.args.onSave({ rating: value }));
  };

  /** The text, and a title and a slug from the cafe while the post has the capture ones. */
  #textFields(): Partial<PostFields> {
    const cafe = this.post.cafe?.name;
    const fields: Partial<PostFields> = {
      ...(cafe && this.post.title === 'New capture' ? { title: cafe } : {}),
      ...(cafe && this.post.slug.startsWith('capture-')
        ? { slug: `${this.post.visited_on}-${slugOf(cafe)}` }
        : {}),
      caption: tagged(this.caption),
      story: this.story,
    };
    return fields;
  }

  saveText = async () => {
    this.message = '';
    if (this.#took(await this.args.onSave(this.#textFields())))
      this.message = SAVED;
  };

  publish = async () => {
    const token = waiter.beginAsync();
    try {
      await this.#publish();
    } finally {
      waiter.endAsync(token);
    }
  };

  /** Saves the text and the deletes. True when the post on the server is the one that shows here. */
  async #saveAll(): Promise<boolean> {
    const fields = this.#textFields();
    this.caption = fields.caption ?? this.caption;
    const seen = this.kept.map((m) => m.id);
    if (!(await this.#commitRemove())) return false;
    if (!this.#took(await this.args.onSave(fields))) return false;
    // An upload can reach the server when its answer does not reach the page.
    if (this.kept.every((m) => seen.includes(m.id)) && !this.uploads.length)
      return true;
    this.#fail(
      'The post has a shot that did not show here. Look at it, then publish.',
    );
    return false;
  }

  async #publish() {
    this.stopCountdown();
    if (!this.canPublish) return;
    this.busy = true;
    this.message = 'Saving…';
    if (!(await this.#saveAll())) {
      this.busy = false;
      return;
    }
    this.message = 'Posting to Instagram…';
    for (;;) {
      const answer = await this.args.onPublish();
      if (!answer.ok) {
        this.#fail(answer.message);
        break;
      }
      if ('post' in answer) {
        this.post = answer.post;
        this.published = true;
        this.message = '';
        break;
      }
      await wait(this.args.pollMs ?? 3000);
    }
    this.busy = false;
  }

  get canSchedule(): boolean {
    return Boolean(this.args.onSchedule) && this.canPublish;
  }

  chooseTime = () => {
    this.holdOff();
    this.choosingTime = true;
  };

  setLaterAt = (event: Event) => {
    this.laterAt = (event.target as HTMLInputElement).value;
  };

  /** Saves the text, then sets the time: the runner posts what is saved. */
  schedule = async () => {
    const at = new Date(this.laterAt);
    if (!this.args.onSchedule || Number.isNaN(at.getTime())) return;
    this.message = '';
    if (!(await this.#saveAll())) return;
    if (this.#took(await this.args.onSchedule(at.toISOString())))
      this.choosingTime = false;
  };

  unschedule = async () => {
    if (!this.args.onSchedule) return;
    this.message = '';
    this.#took(await this.args.onSchedule(null));
  };

  pickCafe = async (id: string | null) => {
    if (this.#took(await this.args.onCafe(id))) this.pickingCafe = false;
  };

  newCafe = async (name: string) => {
    if (this.#took(await this.args.onNewCafe(name))) this.pickingCafe = false;
  };

  <template>
    <section
      class="capture"
      data-step={{this.step}}
      data-testid="studio-capture"
      {{this.section}}
      {{shellCapture this.captures this.captureKind}}
    >
      {{!
        The rail set of the capture on the iPhone Duo: Back, the main action of the step (the Talk
        step has the ball of the page), and the tabs of the steps. It renders only with the rail in the strip, where studio.css hides
        the same controls of the page.
      }}
      <ShellModalItems>
        <RailButton
          @icon={{ChevronLeft}}
          @label="Back"
          {{on "click" this.close}}
        />
        {{#if this.isShoot}}
          <RailAction
            @icon={{Circle}}
            @label="Take photo"
            @push={{false}}
            {{this.railShutter}}
            {{on "click" this.shoot}}
          />
          <RailButton
            @icon={{ImagePlus}}
            @label="Choose files"
            @push={{true}}
            {{on "click" this.chooseFiles}}
          />
        {{else if this.isTell}}
          {{! The red ball of the page is the one control of the microphone. }}
        {{else}}
          <RailAction
            @icon={{Send}}
            @label="Publish to Instagram and the site"
            @push={{false}}
            disabled={{if this.canPublish false true}}
            {{on "click" this.publish}}
          />
        {{/if}}
        <RailTabs
          @label="Steps"
          @value={{this.step}}
          @onValueChange={{this.goToTab}}
          as |tabs|
        >
          {{#each RAIL_STEPS as |s|}}
            <tabs.Tab
              @value={{s.id}}
              @icon={{s.icon}}
              @label={{s.label}}
              aria-disabled={{if (this.isLocked s.id) "true"}}
              data-locked={{if (this.isLocked s.id) ""}}
            />
          {{/each}}
        </RailTabs>
      </ShellModalItems>
      <Toaster
        @position="top-center"
        @theme="dark"
        @visibleToasts={{1}}
        @closeButton={{true}}
        @toastOptions={{this.toastOptions}}
      />
      <p class="sr-only" data-testid="capture-step">{{this.stepLabel}}
        ·
        {{this.stepName}}</p>

      {{#if this.isShoot}}
        <CaptureCamera
          @onCamera={{this.keepCamera}}
          @onPhoto={{this.photo}}
          @onClip={{this.clip}}
          @onFiles={{this.files}}
          @count={{this.shotCount}}
          @recent={{this.recentShots}}
          @failed={{this.uploadFailed}}
        >
          <:top>
            <div class="capture-top">
              <button
                type="button"
                class="glass-chip capture-cafe-chip"
                aria-expanded={{if this.pickingCafe "true" "false"}}
                {{on "click" this.toggleCafe}}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path
                    d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"
                  /><circle cx="12" cy="10" r="2.5" /></svg>
                <span>
                  <strong>{{if
                      this.post.cafe
                      this.post.cafe.name
                      "Add the cafe"
                    }}</strong>
                  <small>{{this.cafePlace}}</small>
                </span>
                <span class="capture-count">{{this.stepLabel}}</span>
              </button>

              <LinkTo
                @route="studio.index"
                class="glass-chip capture-close"
                aria-label="Close"
              ><Icon @icon={{X}} /></LinkTo>
            </div>
            {{#if this.pickingCafe}}
              <div class="glass-panel capture-cafe-panel">
                <CafePicker
                  @cafe={{this.post.cafe}}
                  @onSearch={{@onSearchCafes}}
                  @onPick={{this.pickCafe}}
                  @onNew={{this.newCafe}}
                />
              </div>
            {{/if}}
          </:top>
          <:strip>
            <ol
              class="capture-strip"
              aria-label="Shots"
              data-testid="capture-strip"
            >
              {{#each this.items as |item|}}
                <li aria-label={{item.label}}>
                  {{#if item.src}}<img src={{item.src}} alt="" />{{/if}}
                  {{#if item.clip}}<span
                      class="capture-badge"
                    >Clip</span>{{/if}}
                  {{#if this.canRemove}}
                    <button
                      type="button"
                      class="capture-remove"
                      aria-label={{item.remove}}
                      {{on "click" (fn this.removeShot item.id item.name)}}
                    ><svg
                        class="capture-remove-mark"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      ><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                  {{/if}}
                </li>
              {{/each}}
              {{#each this.uploads as |u|}}
                <li
                  class="capture-pending {{if u.failed 'has-failed'}}"
                  aria-label="{{u.name}}, {{if
                    u.failed
                    'upload failed'
                    'uploading'
                  }}"
                >
                  {{#if u.failed}}
                    <button
                      type="button"
                      class="capture-retry"
                      {{on "click" u.retry}}
                    ><Icon @icon={{RefreshCw}} />Retry</button>
                    <button
                      type="button"
                      class="capture-remove"
                      aria-label={{u.dropLabel}}
                      {{on "click" u.drop}}
                    ><svg
                        class="capture-remove-mark"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      ><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                  {{else}}
                    <span>…</span>
                  {{/if}}
                </li>
              {{/each}}
            </ol>
            {{#if this.removing}}
              <p class="capture-undo" role="status">
                <span>{{this.removing.name}} removed</span>
                <button
                  type="button"
                  class="text-button"
                  {{on "click" this.undo}}
                ><Icon @icon={{Undo2}} />Undo</button>
              </p>
            {{/if}}
          </:strip>
          <:next>
            <button
              type="button"
              class="pill-button"
              {{on "click" this.next}}
            ><Icon @icon={{ArrowRight}} />Next</button>
          </:next>
        </CaptureCamera>
      {{else}}
        <div class="capture-screen">
          <header class="capture-head">
            <button
              type="button"
              class="round-button"
              aria-label="Back"
              {{on "click" this.back}}
            ><Icon @icon={{ChevronLeft}} /></button>
            <span class="capture-eyebrow">{{this.stepLabel}}
              ·
              {{this.stepName}}</span>
            <LinkTo
              @route="studio.index"
              class="round-button"
              aria-label="Close"
            ><Icon @icon={{X}} /></LinkTo>
          </header>

          {{#if this.isTell}}
            <ol class="capture-phases" aria-label="Narration">
              {{#each this.phases as |ph|}}
                <li>
                  {{#if ph.current}}
                    <span
                      class="capture-phase is-current"
                      aria-current="step"
                      data-testid="capture-phase"
                    >{{ph.n}} {{ph.label}}</span>
                  {{else if ph.open}}
                    <button
                      type="button"
                      class="capture-phase {{if ph.done 'is-done'}}"
                      {{on "click" (fn this.goPhase ph.id)}}
                    >{{ph.n}} {{ph.label}}</button>
                  {{else}}
                    <span class="capture-phase">{{ph.n}} {{ph.label}}</span>
                  {{/if}}
                </li>
              {{/each}}
            </ol>

            {{#if this.isTalkPhase}}
              <h2 class="capture-title">How was it?</h2>
              <ToggleGroup
                @type="single"
                @value={{this.rating}}
                @onValueChange={{this.setRating}}
                aria-label="Rating in cups"
                class="capture-cups"
                data-testid="capture-rating"
                as |g|
              >
                {{#each this.cups as |c|}}
                  <g.Item
                    @value={{c.value}}
                    aria-label={{c.label}}
                    class="capture-cup {{if c.full 'is-full'}}"
                  >
                    {{#if c.plus}}5+{{else}}<svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      ><path
                          d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"
                        /><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17" /><path
                          d="M8 3v3M12 3v3"
                        /></svg>{{/if}}
                  </g.Item>
                {{/each}}
              </ToggleGroup>
            {{/if}}
            {{#if this.isSuggestPhase}}
              <h2 class="capture-title">Caption and story</h2>
            {{/if}}
            {{#if this.isDirectPhase}}
              <h2 class="capture-title">How should it change?</h2>
            {{/if}}

            {{#if this.isQuestionView}}
              {{#if this.session}}
                <Livery
                  @livery={{this.livery}}
                  @agent={{this.interviewer}}
                  class="capture-ask"
                >
                  <Chat
                    @session={{this.session}}
                    @catalog={{this.askCatalog}}
                    @registry={{this.registry}}
                    class="capture-ask"
                    as |chat|
                  >
                    {{#if this.question}}
                      <ol
                        class="ask-log"
                        aria-label="The interview"
                        data-testid="ask-log"
                      >
                        {{#each this.askLog as |line|}}
                          <li
                            class="ask-line {{if line.mine 'is-mine'}}"
                            data-line={{line.label}}
                          >
                            <span class="ask-who">{{#unless line.mine}}<Icon
                                  @icon={{Sparkles}}
                                />{{/unless}}{{line.who}}{{#if line.question}}
                                ·
                                <span
                                  data-testid="capture-ask-count"
                                >{{this.askCount}}</span>{{/if}}</span>
                            {{#if line.question}}
                              <div class="ask-bubble is-question">
                                <Render
                                  @spec={{line.question}}
                                  @catalog={{this.askCatalog}}
                                  @registry={{this.registry}}
                                  @actions={{this.askActions}}
                                />
                              </div>
                            {{else}}
                              <p class="ask-bubble">{{line.text}}</p>
                            {{/if}}
                          </li>
                        {{/each}}
                      </ol>
                    {{else if (not this.askFailed)}}
                      <h2 class="capture-title">Claude looks at your shots</h2>
                      <p class="capture-note">The first question comes in a
                        moment. Keep talking if you like.</p>
                    {{/if}}
                    {{#if this.tell.thinking}}
                      <p
                        class="ask-line ask-thinking"
                        role="status"
                        data-testid="ask-thinking"
                      >
                        <svg
                          class="ask-brew"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        ><path
                            d="M4 10h13v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"
                          /><path d="M17 12h1.5a2.5 2.5 0 0 1 0 5H17" /><path
                            class="ask-steam"
                            d="M7 7V4"
                          /><path class="ask-steam" d="M10.5 7V4" /><path
                            class="ask-steam"
                            d="M14 7V4"
                          /></svg>
                        {{this.thinkingText}}
                      </p>
                    {{/if}}
                    {{! The end of the log: each new line, and the thinking line, moves it into view. }}
                    <span
                      class="ask-end"
                      aria-hidden="true"
                      {{this.showNewest this.askLog.length this.tell.thinking}}
                    ></span>
                    {{#if chat.commandError}}
                      <p
                        class="capture-note"
                        role="alert"
                      >{{chat.commandError}}</p>
                    {{else if this.askFailed}}
                      <p
                        class="capture-note"
                        role="alert"
                        data-testid="ask-problem"
                      >{{this.tell.problem}}</p>
                    {{/if}}
                    {{#if this.askFailed}}
                      <button
                        type="button"
                        class="pill-button is-quiet"
                        data-testid="ask-retry"
                        {{on "click" this.retryAsk}}
                      >Try again</button>
                    {{/if}}
                  </Chat>
                </Livery>
              {{/if}}
            {{else if this.isLikedView}}
              <h2 class="capture-title">What you liked</h2>
              <p class="capture-note">The caption and the story use only these
                and your takes.</p>
              <ul
                class="capture-edits capture-liked"
                data-testid="capture-liked"
              >
                {{#each this.likedItems key="id" as |like|}}
                  <li>
                    <span class="capture-like">
                      {{#if like.src}}<img src={{like.src}} alt="" />{{/if}}
                      <span class="capture-like-text">
                        <span>{{like.text}}</span>
                        <span class="capture-version">{{like.mark}}</span>
                      </span>
                    </span>
                    <button
                      type="button"
                      class="text-button"
                      aria-label="Drop {{like.text}}"
                      {{on "click" (fn this.dropLike like.id)}}
                    ><Icon @icon={{X}} />Drop</button>
                  </li>
                {{/each}}
              </ul>
            {{/if}}

            {{#if this.isQuestionView}}
              {{! The mic of Ask is in the answer field, at the bottom. }}
            {{else if this.hasOpenMic}}
              {{#if this.mic}}
                <div
                  class="capture-talk {{if this.listening 'is-on'}}"
                  data-testid="open-mic"
                >
                  <VoiceButton
                    @session={{this.mic}}
                    @mode="toggle"
                    @labels={{this.micLabels}}
                    class="capture-voice"
                  />
                  <div
                    class="capture-wave"
                    aria-hidden="true"
                    data-testid="open-mic-wave"
                    {{this.micWave}}
                  >{{#each this.bars}}<span
                        class="wave-bar"
                      ></span>{{/each}}</div>
                  <p class="capture-talk-text">{{this.micText}}</p>
                </div>
              {{/if}}
            {{else if this.hasMicCard}}
              <div
                class="capture-talk
                  {{if this.talking 'is-on'}}
                  {{if this.isTalkPhase '' 'is-small'}}"
              >
                <button
                  type="button"
                  class="capture-mic"
                  aria-label={{if
                    this.talking
                    "Stop the recording"
                    "Start a recording"
                  }}
                  disabled={{this.busy}}
                  {{hold this.pressMic this.releaseMic}}
                  {{on "click" this.clickMic}}
                >{{#if this.talking}}<span
                      class="capture-stop"
                      aria-hidden="true"
                    ></span>{{else}}<svg
                      class="capture-mic-icon"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    ><rect x="9" y="3" width="6" height="11" rx="3" /><path
                        d="M5 11a7 7 0 0 0 14 0M12 18v3"
                      /></svg>{{/if}}</button>
                <div class="capture-wave" aria-hidden="true" {{this.wave}}><span
                    class="wave-bar"
                  ></span><span class="wave-bar"></span><span
                    class="wave-bar"
                  ></span><span class="wave-bar"></span><span
                    class="wave-bar"
                  ></span><span class="wave-bar"></span><span
                    class="wave-bar"
                  ></span><span class="wave-bar"></span><span
                    class="wave-bar"
                  ></span><span class="wave-bar"></span><span
                    class="wave-bar"
                  ></span><span class="wave-bar"></span></div>
                {{#if this.talking}}
                  <p
                    class="capture-talk-text"
                    data-testid="capture-talking"
                  ><span class="capture-rec-dot" aria-hidden="true">●</span>
                    Listening ·
                    {{this.talkTime}}</p>
                {{else}}
                  <p class="capture-talk-text">{{this.holdHint}}</p>
                {{/if}}
              </div>
              {{#if this.micMessage}}
                <p class="capture-note">{{this.micMessage}}</p>
              {{/if}}

            {{/if}}

            {{#if this.polishing}}
              <div
                class="capture-card capture-polishing"
                aria-live="polite"
                data-testid="capture-polishing"
              >
                <p class="capture-polishing-head">
                  <strong>Polishing in your voice</strong>
                  <span
                    class="capture-polishing-clock"
                  >{{this.polishClock}}</span>
                </p>
                <ol class="capture-polishing-steps">
                  {{#each this.polishSteps as |step|}}
                    <li
                      class="{{if step.done 'is-done'}}
                        {{if step.now 'is-now'}}"
                    >
                      {{#if step.done}}
                        <Icon @icon={{CheckMark}} class="capture-step-mark" />
                      {{else if step.now}}
                        <svg
                          class="capture-spinner capture-step-mark"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        ><circle cx="12" cy="12" r="9" /><path
                            d="M21 12a9 9 0 0 0-9-9"
                          /></svg>
                      {{else}}
                        <span
                          class="capture-step-mark capture-step-wait"
                          aria-hidden="true"
                        ></span>
                      {{/if}}
                      {{step.label}}
                    </li>
                  {{/each}}
                </ol>
                <div class="capture-shimmer" aria-hidden="true">
                  <span></span><span></span><span></span><span></span>
                </div>
              </div>
            {{/if}}

            {{#if this.isQuestionView}}
              <div class="ask-foot" data-testid="ask-actions" data-pinned>
                <form
                  class="ask-composer {{if this.listening 'is-on'}}"
                  data-testid="open-mic"
                  data-size="compact"
                  {{on "submit" this.sendTyped}}
                >
                  <input
                    class="ask-input"
                    type="text"
                    aria-label="Type an answer"
                    placeholder={{if
                      this.listening
                      "Listening…"
                      "Type an answer…"
                    }}
                    enterkeyhint="send"
                    autocomplete="off"
                    value={{this.typed}}
                    {{on "input" this.type}}
                  />
                  <div
                    class="ask-wave"
                    aria-hidden="true"
                    data-testid="open-mic-wave"
                    {{this.micWave}}
                  >{{#each this.bars}}<span
                        class="ask-bar"
                      ></span>{{/each}}</div>
                  {{#if this.typed}}
                    <button
                      type="submit"
                      class="ask-send"
                      aria-label="Send"
                    ><Icon @icon={{ArrowUp}} /></button>
                  {{else if this.mic}}
                    <VoiceButton
                      @session={{this.mic}}
                      @mode="toggle"
                      @labels={{this.micLabels}}
                      class="capture-voice"
                    />
                  {{/if}}
                </form>
                <div class="capture-actions">
                  <button
                    type="button"
                    class="pill-button is-quiet"
                    disabled={{this.polishing}}
                    {{on "click" this.skip}}
                  ><Icon @icon={{ArrowRight}} />Skip</button>
                  <button
                    type="button"
                    class="pill-button"
                    disabled={{this.polishing}}
                    {{on "click" this.nextQuestion}}
                  ><Icon @icon={{ArrowRight}} />{{this.nextLabel}}</button>
                </div>
              </div>
            {{else if this.isLikedView}}
              <div class="capture-actions" data-pinned>
                <button
                  type="button"
                  class="pill-button is-quiet"
                  disabled={{if this.canAskMore false true}}
                  {{on "click" this.oneMore}}
                ><Icon @icon={{MessageSquare}} />One more</button>
                <button
                  type="button"
                  class="pill-button"
                  disabled={{this.polishing}}
                  {{on "click" this.runPolish}}
                ><Icon @icon={{Sparkles}} />Suggest a caption and story</button>
              </div>
            {{/if}}

            {{#if this.isTalkPhase}}
              {{#if this.takes.length}}
                <ul class="capture-takes" data-testid="capture-takes">
                  {{#each this.takes as |t|}}
                    <li>
                      <span>Take
                        {{t.n}}{{#if t.length}} · {{t.length}}{{/if}}
                        ·
                        {{t.state}}</span>
                      {{#if t.canTranscribe}}
                        <button
                          type="button"
                          class="text-button"
                          aria-label="Transcribe take {{t.n}}"
                          {{on "click" (fn this.transcribe t.id)}}
                        ><Icon @icon={{FileText}} />Transcribe</button>
                      {{/if}}
                      {{#if t.transcript}}
                        <textarea
                          class="capture-transcript"
                          rows="4"
                          aria-label="What you said in take {{t.n}}"
                          value={{t.words}}
                          {{on "change" (fn this.correct t.id)}}
                        ></textarea>
                        <span
                          class="capture-fillers"
                          data-testid="capture-fillers-{{t.n}}"
                        >{{t.fillers}}</span>
                        {{#if t.fillers}}
                          <button
                            type="button"
                            class="text-button"
                            aria-label="Put back the fillers of take {{t.n}}"
                            {{on "click" (fn this.put t.id)}}
                          ><Icon @icon={{Undo2}} />Put back</button>
                        {{/if}}
                      {{/if}}
                    </li>
                  {{/each}}
                </ul>
              {{/if}}
              {{#if this.session}}
                <div class="capture-actions">
                  <button
                    type="button"
                    class="pill-button is-quiet"
                    disabled={{this.polishing}}
                    {{on "click" this.runPolish}}
                  ><Icon @icon={{ArrowRight}} />Next</button>
                  <button
                    type="button"
                    class="pill-button is-quiet"
                    {{on "click" this.writeIt}}
                  ><Icon @icon={{Pencil}} />Write it yourself</button>
                  <button
                    type="button"
                    class="pill-button"
                    {{on "click" this.startAsk}}
                  ><Icon @icon={{MessageSquare}} />Ask me</button>
                </div>
              {{else}}
                <div class="capture-actions">
                  <button
                    type="button"
                    class="pill-button is-quiet"
                    {{on "click" this.next}}
                  ><Icon @icon={{ArrowRight}} />Next</button>
                  <button
                    type="button"
                    class="pill-button is-quiet"
                    {{on "click" this.writeIt}}
                  ><Icon @icon={{Pencil}} />Write it yourself</button>
                  <button
                    type="button"
                    class="pill-button"
                    data-testid="capture-polish"
                    disabled={{if this.canPolish false true}}
                    {{on "click" this.runPolish}}
                  >{{#if this.polishing}}<svg
                        class="capture-spinner"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      ><circle cx="12" cy="12" r="9" /><path
                          d="M21 12a9 9 0 0 0-9-9"
                        /></svg>Polishing…{{else}}<Icon
                        @icon={{Sparkles}}
                      />Suggest a caption and story{{/if}}</button>
                </div>
              {{/if}}
            {{/if}}

            {{#if this.isDirectPhase}}
              <div class="capture-quick">
                {{#each this.quick as |q|}}
                  <button
                    type="button"
                    class="capture-quick-button"
                    aria-pressed={{if q.on "true" "false"}}
                    disabled={{this.polishing}}
                    {{on "click" (fn this.direct q.label)}}
                  ><Icon @icon={{Sparkles}} />{{q.label}}</button>
                {{/each}}
              </div>
              {{#if this.lastDirection}}
                <p
                  class="capture-direction"
                  data-testid="capture-direction"
                >“{{this.lastDirection}}”</p>
              {{/if}}
            {{/if}}

            {{#if this.hasScript}}
              <div class="capture-card capture-script">
                {{#if this.isDirectPhase}}
                  <span class="capture-version">{{this.versionLabel}}</span>
                {{/if}}
                <Dictate @onSpeech={{this.speech}}>
                  <div class="capture-field">Caption
                    <span class="dictate-box"><textarea
                        rows="4"
                        aria-label="Caption"
                        value={{this.caption}}
                        {{on "input" this.setCaption}}
                      ></textarea></span>
                  </div>
                  <div class="capture-field">Story
                    <span class="dictate-box"><textarea
                        rows="6"
                        aria-label="Story"
                        value={{this.story}}
                        {{on "input" this.setStory}}
                      ></textarea></span>
                  </div>
                </Dictate>
                {{#if this.canGoBack}}
                  <button
                    type="button"
                    class="text-button"
                    {{on "click" this.backVersion}}
                  ><Icon @icon={{Undo2}} />{{this.backLabel}}</button>
                {{/if}}
              </div>
            {{/if}}

            {{#if this.isSuggestPhase}}
              {{#if this.polish}}
                <ul class="capture-edits" data-testid="capture-edits">
                  {{#each this.edits as |e|}}
                    <li class={{if e.rejected "is-rejected"}}>
                      {{#if e.ask}}
                        <span><span class="capture-version">{{e.mark}}</span>
                          +
                          {{e.after}}</span>
                        {{#unless e.rejected}}
                          <button
                            type="button"
                            class="text-button"
                            aria-label="Drop edit {{e.n}}"
                            {{on "click" (fn this.dropEdit e.i)}}
                          ><Icon @icon={{X}} />Drop</button>
                        {{/unless}}
                      {{else}}
                        <span><s>{{e.before}}</s> → {{e.after}}</span>
                        {{#if e.revertible}}
                          {{#unless e.rejected}}
                            <button
                              type="button"
                              class="text-button"
                              aria-label="Undo edit {{e.n}}"
                              {{on "click" (fn this.reject e.i)}}
                            ><Icon @icon={{Undo2}} />Undo</button>
                          {{/unless}}
                        {{/if}}
                      {{/if}}
                    </li>
                  {{/each}}
                </ul>
                {{#if this.notes.length}}
                  <ul class="capture-notes" data-testid="capture-notes">
                    {{#each this.notes as |note|}}<li>{{note}}</li>{{/each}}
                  </ul>
                {{else}}
                  <p class="capture-ok">Sounds like you.</p>
                {{/if}}
              {{/if}}
              <div class="capture-actions">
                <button
                  type="button"
                  class="pill-button is-quiet"
                  {{on "click" this.giveDirection}}
                ><Icon @icon={{MessageSquare}} />Give direction</button>
                <button
                  type="button"
                  class="pill-button"
                  {{on "click" this.next}}
                ><Icon @icon={{ArrowRight}} />Next</button>
              </div>
            {{/if}}

            {{#if this.isDirectPhase}}
              <button
                type="button"
                class="pill-button capture-bottom"
                {{on "click" this.next}}
              ><Icon @icon={{CheckMark}} />Use this</button>
            {{/if}}

            {{#if this.message}}
              <p role="status" class="capture-note">{{this.message}}</p>
            {{/if}}
          {{/if}}

          {{#if this.isPost}}
            <article
              class="ig-card"
              aria-label="Instagram preview"
              data-testid="ig-preview"
            >
              <div class="ig-head" data-testid="ig-where">
                <img class="ig-avatar" src="/joe.jpg" alt="" />
                <span class="ig-who">
                  <strong>joegaudet</strong>
                  {{#if this.post.cafe}}
                    <small>{{this.igPlace}}</small>
                  {{/if}}
                </span>
              </div>
              {{#if this.igSlides.length}}
                <ol class="ig-slides" aria-label="Slides">
                  {{#each this.igSlides key="id" as |slide|}}
                    <li class="ig-slide" data-testid="ig-slide">
                      {{#if slide.src}}
                        <img
                          src={{slide.src}}
                          alt=""
                          data-testid="ig-slide-image"
                        />
                      {{/if}}
                      {{#if slide.clip}}<span class="ig-clip">Clip</span>{{/if}}
                    </li>
                  {{/each}}
                </ol>
                {{#if this.canOrder}}
                  <ol class="ig-order" aria-label="Order of the slides">
                    {{#each this.igSlides key="id" as |slide i|}}
                      <li
                        class="ig-thumb
                          {{if (this.isSlideLifted i) 'is-lifted'}}
                          {{if (this.isSlideTarget i) 'is-target'}}"
                        data-reorder-index={{i}}
                      >
                        <button
                          type="button"
                          class="ig-thumb-grip"
                          aria-label={{slide.grip}}
                          {{reorderHandle
                            this.slideDrag
                            i
                            this.moveSlide
                            this.slideDragged
                          }}
                        >{{#if slide.src}}<img
                              src={{slide.src}}
                              alt=""
                            />{{/if}}<span
                            class="ig-thumb-place"
                          >{{slide.place}}</span></button>
                      </li>
                    {{/each}}
                  </ol>
                  <p class="ig-order-hint">Drag a photo to change the order.
                    Photo 1 is the cover.</p>
                {{/if}}
                <p
                  class="sr-only"
                  aria-live="polite"
                  data-testid="slide-said"
                >{{this.slideSaid}}</p>
                {{#if this.igMany}}
                  <p class="ig-dots" aria-hidden="true">
                    {{#each this.igSlides as |slide|}}<span
                        class="ig-dot {{if slide.first 'is-on'}}"
                      ></span>{{/each}}
                  </p>
                {{/if}}
              {{else}}
                <div class="ig-empty">Instagram takes JPEG photos and MP4 or MOV
                  clips. This post has none yet.</div>
              {{/if}}
              <div class="ig-actions" aria-hidden="true">
                <svg class="ig-icon" viewBox="0 0 24 24"><path
                    d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
                  /></svg>
                <svg class="ig-icon" viewBox="0 0 24 24"><path
                    d="M20 12a8 8 0 1 1-3.1-6.3L20 5l-.7 3.1A8 8 0 0 1 20 12z"
                  /></svg>
                <svg class="ig-icon" viewBox="0 0 24 24"><path
                    d="M21 3 10 14M21 3l-7 18-4-7-7-4z"
                  /></svg>
                <svg class="ig-icon ig-save" viewBox="0 0 24 24"><path
                    d="M6 3h12v18l-6-4-6 4z"
                  /></svg>
              </div>
              <p class="ig-caption" data-testid="ig-caption"><strong
                >joegaudet</strong>
                {{this.igCaption}}</p>
              {{#if this.siteOnly}}
                <p class="ig-note">{{this.siteOnly}}</p>
              {{/if}}
            </article>

            <div class="capture-edit" {{this.holdOffInside}}>
              <p class="capture-rated">{{this.rated}}</p>
              <Dictate @onSpeech={{this.speech}}>
                <span class="dictate-box"><textarea
                    class="capture-caption"
                    aria-label="Caption"
                    rows="4"
                    value={{this.caption}}
                    {{on "input" this.setCaption}}
                  ></textarea></span>
                <div class="capture-story">The story for the site
                  <span class="dictate-box"><textarea
                      rows="5"
                      aria-label="The story for the site"
                      value={{this.story}}
                      {{on "input" this.setStory}}
                    ></textarea></span>
                </div>
              </Dictate>
            </div>

            <div class="capture-go">
              {{#if this.countdown}}
                <div class="capture-countdown" aria-hidden="true">
                  <span>{{this.countdown}}</span>
                </div>
              {{/if}}
              <p
                class="capture-status"
                role="status"
                data-testid="capture-status"
              >{{this.status}}</p>
              {{#if this.post.instagram.permalink}}
                <a
                  href={{this.post.instagram.permalink}}
                  target="_blank"
                  rel="noopener noreferrer"
                >See it on Instagram</a>
              {{/if}}
              {{#if this.countdown}}
                <button
                  type="button"
                  class="pill-button is-quiet"
                  {{on "click" this.holdOff}}
                ><Icon @icon={{Pencil}} />Wait, let me edit</button>
                {{#if @onSchedule}}
                  <button
                    type="button"
                    class="text-button"
                    {{on "click" this.chooseTime}}
                  ><Icon @icon={{Clock}} />Post later</button>
                {{/if}}
              {{else if this.post.publish_at}}
                <button
                  type="button"
                  class="pill-button is-quiet"
                  {{on "click" this.unschedule}}
                ><Icon @icon={{X}} />Cancel the scheduled post</button>
              {{else if this.choosingTime}}
                <label class="capture-when">Post after
                  <input
                    type="datetime-local"
                    value={{this.laterAt}}
                    {{on "input" this.setLaterAt}}
                  />
                </label>
                <button
                  type="button"
                  class="pill-button"
                  disabled={{if this.canSchedule false true}}
                  {{on "click" this.schedule}}
                ><Icon @icon={{Clock}} />Post later</button>
              {{else}}
                {{#if this.confirmingDelete}}
                  <ButtonGroup
                    class="capture-group"
                    aria-label="Delete the draft"
                  >
                    <button
                      type="button"
                      class="capture-group-button is-danger"
                      {{on "click" this.deletePost}}
                    ><Icon @icon={{Trash2}} />Delete for good</button>
                    <button
                      type="button"
                      class="capture-group-button"
                      {{on "click" this.keep}}
                    ><Icon @icon={{X}} />Keep it</button>
                  </ButtonGroup>
                {{else}}
                  <ButtonGroup
                    class="capture-group"
                    aria-label="Post"
                    data-testid="capture-post-actions"
                  >
                    <button
                      type="button"
                      class="capture-group-button is-primary"
                      disabled={{if this.canPublish false true}}
                      {{on "click" this.publish}}
                    ><Icon @icon={{Send}} />Publish to Instagram and the site</button>
                    {{#if @onSchedule}}
                      <button
                        type="button"
                        class="capture-group-button"
                        disabled={{if this.canSchedule false true}}
                        {{on "click" this.chooseTime}}
                      ><Icon @icon={{Clock}} />Post later</button>
                    {{/if}}
                    <button
                      type="button"
                      class="capture-group-button"
                      {{on "click" this.saveText}}
                    ><Icon @icon={{Save}} />Save draft</button>
                    {{#if @onDelete}}
                      <button
                        type="button"
                        class="capture-group-button is-danger"
                        {{on "click" this.askDelete}}
                      ><Icon @icon={{Trash2}} />Delete</button>
                    {{/if}}
                  </ButtonGroup>
                {{/if}}
              {{/if}}
            </div>
          {{/if}}
        </div>
      {{/if}}
    </section>
  </template>
}
